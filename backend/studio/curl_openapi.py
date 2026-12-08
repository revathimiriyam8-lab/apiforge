"""
Server-side cURL parser/generator and OpenAPI 3.0 YAML/JSON import/export using PyYAML.
"""
from __future__ import annotations

import json
import re
import shlex
import time
from typing import Any
from urllib.parse import parse_qsl, urlparse, urlunparse

import yaml

from .storage import utc_now_iso

VALID_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}


def parse_curl_command(curl_text: str) -> dict[str, Any]:
    normalized = re.sub(r"\\\r?\n", " ", curl_text or "").strip()
    if not normalized:
        raise ValueError("Paste a cURL command to import.")

    try:
        tokens = shlex.split(normalized)
    except ValueError as exc:
        raise ValueError(f"Could not tokenize cURL command: {exc}") from exc

    if not tokens:
        raise ValueError("Empty cURL command.")

    idx = 1 if tokens[0].lower() == "curl" else 0
    method: str | None = None
    raw_url = ""
    headers: list[dict[str, Any]] = []
    params: list[dict[str, Any]] = []
    auth: dict[str, Any] = {"type": "none"}
    data_chunks: list[str] = []
    form_rows: list[dict[str, Any]] = []
    is_urlencoded = False
    is_multipart = False

    while idx < len(tokens):
        tok = tokens[idx]
        if tok in ("-X", "--request") and idx + 1 < len(tokens):
            idx += 1
            m = tokens[idx].upper()
            method = m if m in VALID_METHODS else "GET"
        elif tok in ("-H", "--header") and idx + 1 < len(tokens):
            idx += 1
            hdr = tokens[idx]
            if ":" in hdr:
                k, v = hdr.split(":", 1)
                k, v = k.strip(), v.strip()
                if k.lower() == "authorization" and v.startswith("Bearer "):
                    auth = {"type": "bearer", "token": v[7:].strip()}
                else:
                    headers.append({"id": f"h-{len(headers)}", "key": k, "value": v, "enabled": True})
        elif tok in ("-u", "--user") and idx + 1 < len(tokens):
            idx += 1
            creds = tokens[idx]
            user, _, pwd = creds.partition(":")
            auth = {"type": "basic", "username": user, "password": pwd}
        elif tok in ("-d", "--data", "--data-raw", "--data-binary") and idx + 1 < len(tokens):
            idx += 1
            data_chunks.append(tokens[idx])
        elif tok == "--data-urlencode" and idx + 1 < len(tokens):
            idx += 1
            is_urlencoded = True
            k, _, v = tokens[idx].partition("=")
            form_rows.append({"id": f"f-{len(form_rows)}", "key": k, "value": v, "enabled": True})
        elif tok in ("-F", "--form") and idx + 1 < len(tokens):
            idx += 1
            is_multipart = True
            k, _, v = tokens[idx].partition("=")
            form_rows.append({"id": f"f-{len(form_rows)}", "key": k, "value": v, "enabled": True})
        elif tok in ("-I", "--head"):
            method = "HEAD"
        elif tok == "--url" and idx + 1 < len(tokens):
            idx += 1
            raw_url = tokens[idx]
        elif not tok.startswith("-") and not raw_url:
            raw_url = tok
        idx += 1

    if not raw_url:
        raise ValueError("Could not find a target URL in the cURL command.")

    is_mock = raw_url.startswith("/mock-server/")
    parsed = urlparse(f"http://mock.apiforge.local{raw_url}" if is_mock else raw_url)
    for k, v in parse_qsl(parsed.query, keep_blank_values=True):
        params.append({"id": f"p-{len(params)}", "key": k, "value": v, "enabled": True})

    clean_url = parsed.path if is_mock else urlunparse(parsed._replace(query=""))
    combined_data = "&".join(data_chunks)

    if not method:
        method = "POST" if (combined_data or form_rows) else "GET"

    body: dict[str, Any] = {"mode": "none", "raw": "", "formRows": []}
    if is_multipart:
        body = {"mode": "multipart", "raw": "", "formRows": form_rows}
    elif is_urlencoded:
        body = {"mode": "urlencoded", "raw": "", "formRows": form_rows}
    elif combined_data:
        try:
            parsed_json = json.loads(combined_data)
            body = {"mode": "json", "raw": json.dumps(parsed_json, indent=2), "formRows": []}
        except json.JSONDecodeError:
            body = {"mode": "raw", "raw": combined_data, "formRows": []}

    leaf = [seg for seg in parsed.path.split("/") if seg][-1:] or ["Request"]
    return {
        "name": f"Imported {method} {leaf[0]}",
        "method": method,
        "url": clean_url,
        "params": params,
        "headers": headers,
        "auth": auth,
        "body": body,
    }


def import_openapi_spec(raw_content: str) -> dict[str, Any]:
    if not raw_content or not raw_content.strip():
        raise ValueError("OpenAPI specification content is empty.")

    try:
        spec = json.loads(raw_content)
    except json.JSONDecodeError:
        try:
            spec = yaml.safe_load(raw_content)
        except yaml.YAMLError as exc:
            raise ValueError(f"Could not parse OpenAPI as JSON or YAML: {exc}") from exc

    if not isinstance(spec, dict) or (not spec.get("openapi") and not spec.get("swagger")):
        raise ValueError('OpenAPI document must include an "openapi" or "swagger" version field.')
