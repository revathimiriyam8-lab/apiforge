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

