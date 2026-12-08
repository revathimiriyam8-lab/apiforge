"""
Genuine Python HTTPX request execution engine for APIForge Studio.
Implements strict SSRF protection, DNS + redirect IP validation, TLS verification
enabled by default, live cancellation, error categorization, and isolated Flask mock dispatch.
"""
from __future__ import annotations

import base64
import ipaddress
import re
import socket
import threading
import time
from typing import Any
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

import httpx
from django.conf import settings as django_settings

from .validators import ExecuteRequestModel, validate_header_name

MAX_RESPONSE_BYTES = 5 * 1024 * 1024  # 5 MB safety limit
MOCK_PATH_RE = re.compile(r"^/mock-server/([a-zA-Z0-9_-]+)(/.*)?$")

BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
}

CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")

_inflight_lock = threading.Lock()
_inflight_clients: dict[str, tuple[threading.Event, list[httpx.Client]]] = {}


class TargetBlockedError(Exception):
    category = "blocked_target"


class InvalidRequestError(Exception):
    category = "invalid_request"


class ConnectionTargetError(Exception):
    category = "connection"


def cancel_in_flight(request_id: str) -> bool:
    with _inflight_lock:
        entry = _inflight_clients.get(request_id)
        if not entry:
            return False
        cancel_event, clients = entry
        cancel_event.set()
        for c in list(clients):
            try:
                c.close()
            except Exception:
                pass
        return True


def is_blocked_ip(raw_ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(raw_ip.strip().lower())
    except ValueError:
        return True

    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped

    if (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    ):
        return True

    if isinstance(addr, ipaddress.IPv4Address) and addr in CGNAT_NET:
        return True

    return False


def assert_safe_external_url(url_str: str) -> str:
    parsed = urlparse(url_str)
    if parsed.scheme not in ("http", "https"):
        raise TargetBlockedError(
            f'Unsupported protocol "{parsed.scheme}:". Only http: and https: are allowed.'
        )

    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise InvalidRequestError("Invalid URL format: missing host name.")

    if host in BLOCKED_HOSTNAMES or host.endswith(".localhost") or host.endswith(".internal"):
        raise TargetBlockedError(
            f'Target host "{host}" is blocked by network boundary protection. Use the isolated Mock Server (/mock-server/<id>/...) for local testing.'
        )

    # Check literal IP first
    try:
        ipaddress.ip_address(host)
        if is_blocked_ip(host):
            raise TargetBlockedError(
                f'Target IP "{host}" is in a private, loopback, or link-local range and is blocked for security.'
            )
        return url_str
    except ValueError:
        pass

    # Resolve DNS and check every returned address
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ConnectionTargetError(f'Could not resolve host "{host}": {exc}') from exc

    if not infos:
        raise ConnectionTargetError(f'DNS returned no addresses for "{host}".')

    for info in infos:
        sockaddr = info[4]
        ip_str = sockaddr[0]
        if is_blocked_ip(ip_str):
            raise TargetBlockedError(
                f'Host "{host}" resolves to a private or reserved address and is blocked by network boundary protection.'
            )

    return url_str


def build_final_url(payload: ExecuteRequestModel) -> str:
    raw = payload.url.strip()
    is_mock = raw.startswith("/mock-server/")
    parsed = urlparse(f"http://mock.apiforge.local{raw}" if is_mock else raw)

    query_pairs = list(parse_qsl(parsed.query, keep_blank_values=True))
    for row in payload.params:
        if row.enabled and row.key.strip():
            query_pairs.append((row.key.strip(), row.value or ""))

    if (
        payload.auth.type == "apikey"
        and payload.auth.apiKeyIn == "query"
        and payload.auth.apiKeyName
        and payload.auth.apiKeyName.strip()
    ):
        key_name = payload.auth.apiKeyName.strip()
        query_pairs = [(k, v) for (k, v) in query_pairs if k != key_name]
        query_pairs.append((key_name, payload.auth.apiKeyValue or ""))

    new_query = urlencode(query_pairs)
    rebuilt = parsed._replace(query=new_query)
    if is_mock:
        return f"{rebuilt.path}?{rebuilt.query}" if rebuilt.query else rebuilt.path
    return urlunparse(rebuilt)


def build_headers_and_body(payload: ExecuteRequestModel) -> tuple[dict[str, str], bytes | None, dict[str, Any] | None]:
    headers: dict[str, str] = {}
    for row in payload.headers:
        if row.enabled and row.key.strip() and validate_header_name(row.key):
            headers[row.key.strip()] = str(row.value or "").replace("\r", "").replace("\n", "")

    auth = payload.auth
    if auth.type == "bearer" and auth.token:
        headers["Authorization"] = f"Bearer {auth.token.replace(chr(13), '').replace(chr(10), '')}"
    elif auth.type == "basic":
        raw_creds = f"{auth.username or ''}:{auth.password or ''}".encode("utf-8")
        headers["Authorization"] = f"Basic {base64.b64encode(raw_creds).decode('ascii')}"
    elif auth.type == "apikey" and auth.apiKeyIn != "query" and auth.apiKeyName and auth.apiKeyName.strip():
        headers[auth.apiKeyName.strip()] = (auth.apiKeyValue or "").replace("\r", "").replace("\n", "")
    elif auth.type == "custom" and auth.customHeaderName and auth.customHeaderName.strip():
        headers[auth.customHeaderName.strip()] = (auth.customHeaderValue or "").replace("\r", "").replace("\n", "")

    if not any(k.lower() == "user-agent" for k in headers):
        headers["User-Agent"] = "APIForge-Studio/2.0 (Python-HTTPX)"

    if payload.method in ("GET", "HEAD") or payload.body.mode == "none":
        return headers, None, None

    has_ct = any(k.lower() == "content-type" for k in headers)
    if payload.body.mode == "json":
        if not has_ct:
            headers["Content-Type"] = "application/json"
        return headers, (payload.body.raw or "").encode("utf-8"), None

    if payload.body.mode == "raw":
        if not has_ct:
            headers["Content-Type"] = "text/plain; charset=utf-8"
        return headers, (payload.body.raw or "").encode("utf-8"), None

    if payload.body.mode == "urlencoded":
        pairs = [(r.key.strip(), r.value or "") for r in payload.body.formRows if r.enabled and r.key.strip()]
        if not has_ct:
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        return headers, urlencode(pairs).encode("utf-8"), None

    if payload.body.mode == "multipart":
        files_payload = {
            r.key.strip(): (None, r.value or "")
            for r in payload.body.formRows
            if r.enabled and r.key.strip()
        }
        # Remove manual content-type so httpx generates boundary cleanly
        headers = {k: v for k, v in headers.items() if k.lower() != "content-type"}
        return headers, None, files_payload

    return headers, None, None


def _is_raster_image(content_type: str) -> bool:
    ct = (content_type or "").lower()
    return any(t in ct for t in ("image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"))


def _dispatch_to_isolated_flask_mock(
    method: str,
    final_url: str,
    headers: dict[str, str],
    body_bytes: bytes | None,
    timeout_s: float,
