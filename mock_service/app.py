"""
Isolated Local Mock API Server powered by Flask.
Reads route definitions from APIForgeProjects/mocks/mocks.json, enforces start/stop
isolation, matches :param paths plus query/header conditions, and records redacted logs.
Bound strictly to 127.0.0.1 (never exposed publicly by default).
"""
from __future__ import annotations

import json
import os
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import unquote

from flask import Flask, Response, jsonify, request

ALL_HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
TEMPLATE_TOKEN_RE = re.compile(r"\{\{\$(param|query)\.([a-zA-Z0-9_-]+)\}\}")
REDACTED_HEADERS = {"authorization", "cookie", "x-api-key", "proxy-authorization"}


def _normalize_path(raw: str) -> str:
    cleaned = (raw or "/").strip().split("?", 1)[0]
    if not cleaned.startswith("/"):
        cleaned = f"/{cleaned}"
    return cleaned[:-1] if len(cleaned) > 1 and cleaned.endswith("/") else cleaned


def _match_route_path(pattern: str, actual: str) -> dict[str, str] | None:
    pat_segs = [s for s in _normalize_path(pattern).split("/") if s]
    act_segs = [s for s in _normalize_path(actual).split("/") if s]
    if len(pat_segs) != len(act_segs):
        return None
    params: dict[str, str] = {}
    for p, a in zip(pat_segs, act_segs):
        if p.startswith(":"):
            params[p[1:]] = unquote(a)
        elif p != a:
            return None
    return params


def _redact_headers(headers_dict: dict[str, str]) -> dict[str, str]:
    return {
        k: ("[REDACTED]" if k.lower() in REDACTED_HEADERS else v)
        for k, v in headers_dict.items()
    }


def _render_template(template: str, params: dict[str, str], query: dict[str, str]) -> str:
    def _sub(match: re.Match[str]) -> str:
        src, key = match.group(1), match.group(2)
        if src == "param":
            return params.get(key, "")
        if src == "query":
            return query.get(key, "")
        return ""

    return TEMPLATE_TOKEN_RE.sub(_sub, template or "")


def _read_json(path: Path, fallback: Any) -> Any:
    if not path.exists():
        return fallback
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, json.JSONDecodeError):
        return fallback


def _atomic_write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.{int(time.time() * 1000)}.tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
    os.replace(tmp, path)


def create_mock_app(projects_dir: Path | str | None = None) -> Flask:
    app = Flask(__name__)
    root_dir = Path(
        projects_dir
        or os.environ.get("APIFORGE_PROJECTS_DIR")
        or (Path(__file__).resolve().parent.parent / "APIForgeProjects")
    ).resolve()
    mocks_file = root_dir / "mocks" / "mocks.json"
    logs_file = root_dir / "mocks" / "request-logs.json"

    def append_log(entry: dict[str, Any]) -> None:
        logs = _read_json(logs_file, [])
        if not isinstance(logs, list):
            logs = []
        _atomic_write_json(logs_file, [entry, *logs][:200])

    @app.route("/health", methods=["GET"])
    def mock_service_health() -> Response:
        return jsonify({"ok": True, "service": "apiforge-flask-mock", "isolated": True})

    @app.route("/mock-server/<server_id>", defaults={"subpath": ""}, methods=ALL_HTTP_METHODS)
    @app.route("/mock-server/<server_id>/<path:subpath>", methods=ALL_HTTP_METHODS)
    def handle_mock(server_id: str, subpath: str) -> Response:
        start = time.perf_counter()
        if not re.match(r"^[a-zA-Z0-9_-]{1,80}$", server_id):
            return jsonify({"error": "Invalid mock server identifier"}), 400

        norm_subpath = _normalize_path(f"/{subpath}")
        method = request.method.upper()
        query = {k: v for k, v in request.args.items()}
        req_headers = {k: v for k, v in request.headers.items()}
        lower_headers = {k.lower(): v for k, v in req_headers.items()}
        raw_body = request.get_data(as_text=True)[:4000]

        servers = _read_json(mocks_file, [])
        server = next((s for s in servers if isinstance(s, dict) and s.get("id") == server_id), None)

        if not server:
            resp = jsonify({"error": f'No mock server found with ID "{server_id}".'})
            resp.status_code = 404
            resp.headers["X-APIForge-Mock"] = "isolated-flask"
            return resp

        if not server.get("running", False):
            duration_ms = round((time.perf_counter() - start) * 1000)
            append_log(
                {
                    "id": f"mlog-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}",
                    "serverId": server_id,
                    "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                    "method": method,
                    "path": norm_subpath,
                    "query": query,
                    "headers": _redact_headers(req_headers),
                    "body": raw_body,
                    "matchedRouteId": None,
                    "matchedRouteName": None,
                    "statusCode": 503,
                    "durationMs": duration_ms,
                }
            )
            resp = jsonify({"error": f'Mock server "{server.get("name", server_id)}" is currently stopped.'})
            resp.status_code = 503
            resp.headers["X-APIForge-Mock"] = "isolated-flask"
            return resp

        matched_route = None
        matched_params: dict[str, str] = {}
        for route in server.get("routes") or []:
            if not route.get("enabled", True):
                continue
            if str(route.get("method", "GET")).upper() != method:
                continue
            params = _match_route_path(str(route.get("path", "/")), norm_subpath)
            if params is None:
                continue

            mq_key = (route.get("matchQueryKey") or "").strip()
            if mq_key:
                if mq_key not in query:
                    continue
                mq_val = route.get("matchQueryValue") or ""
                if mq_val and query.get(mq_key) != mq_val:
                    continue

            mh_key = (route.get("matchHeaderKey") or "").strip().lower()
            if mh_key:
                if mh_key not in lower_headers:
                    continue
                mh_val = route.get("matchHeaderValue") or ""
                if mh_val and lower_headers.get(mh_key) != mh_val:
                    continue

            matched_route = route
            matched_params = params
            break

        if not matched_route:
            duration_ms = round((time.perf_counter() - start) * 1000)
            append_log(
                {
                    "id": f"mlog-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}",
                    "serverId": server_id,
                    "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                    "method": method,
                    "path": norm_subpath,
                    "query": query,
                    "headers": _redact_headers(req_headers),
                    "body": raw_body,
                    "matchedRouteId": None,
                    "matchedRouteName": None,
                    "statusCode": 404,
                    "durationMs": duration_ms,
                }
            )
            available = [f'{r.get("method")} {r.get("path")}' for r in (server.get("routes") or []) if r.get("enabled", True)]
            resp = jsonify(
                {
                    "error": f'No enabled route matched {method} {norm_subpath} on mock server "{server.get("name", server_id)}".',
                    "availableRoutes": available,
                }
            )
            resp.status_code = 404
            resp.headers["X-APIForge-Mock"] = "isolated-flask"
            return resp

        delay_ms = max(0, min(int(matched_route.get("delayMs") or 0), 3000))
        if delay_ms > 0:
            time.sleep(delay_ms / 1000.0)

        rendered_body = _render_template(str(matched_route.get("body") or ""), matched_params, query)
        status_code = max(100, min(int(matched_route.get("statusCode") or 200), 599))

        out_headers: dict[str, str] = {
            "Content-Type": "application/json; charset=utf-8",
            "X-APIForge-Mock": f"{server_id} (flask)",
        }
        for row in matched_route.get("headers") or []:
            if row.get("enabled", True) and str(row.get("key") or "").strip():
                out_headers[str(row["key"]).strip()] = str(row.get("value") or "").replace("\r", "").replace("\n", "")

        duration_ms = round((time.perf_counter() - start) * 1000)
        append_log(
            {
                "id": f"mlog-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}",
                "serverId": server_id,
                "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                "method": method,
                "path": norm_subpath,
                "query": query,
                "headers": _redact_headers(req_headers),
                "body": raw_body,
                "matchedRouteId": matched_route.get("id"),
                "matchedRouteName": matched_route.get("name"),
                "statusCode": status_code,
                "durationMs": duration_ms,
            }
        )

        return Response(rendered_body, status=status_code, headers=out_headers)

    return app


app = create_mock_app()

if __name__ == "__main__":
    port = int(os.environ.get("MOCK_PORT", "5055"))
    # Strictly loopback-only so mock server is never exposed publicly
    app.run(host="127.0.0.1", port=port, debug=False, use_reloader=False, threaded=True)
