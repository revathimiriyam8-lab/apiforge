"""
Local JSON file storage engine for APIForge Studio (strictly database-free).
Stores collections, environments, history, docs, mocks, backups, and settings
under APIForgeProjects/ with strict path confinement and atomic writes.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from django.conf import settings as django_settings

DEFAULT_SETTINGS: dict[str, Any] = {
    "theme": "dark",
    "defaultTimeoutMs": 15000,
    "verifyTls": True,
    "followRedirects": True,
    "maxRedirects": 5,
    "maxHistoryEntries": 200,
    "storeSensitiveInHistory": False,
    "projectDir": "APIForgeProjects",
}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def get_project_root() -> Path:
    return Path(django_settings.APIFORGE_PROJECTS_DIR).resolve()


def _dirs() -> dict[str, Path]:
    root = get_project_root()
    return {
        "root": root,
        "collections": root / "collections",
        "environments": root / "environments",
        "history": root / "history",
        "documentation": root / "documentation",
        "mocks": root / "mocks",
        "backups": root / "backups",
    }


def sanitize_id(raw: str) -> str:
    if not isinstance(raw, str):
        raise ValueError("Identifier must be a string")
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "-", raw)
    cleaned = re.sub(r"-+", "-", cleaned).strip("-")[:80]
    if not cleaned:
        raise ValueError("Invalid identifier")
    return cleaned


def safe_path(base_dir: Path, filename: str) -> Path:
    resolved_base = base_dir.resolve()
    resolved_target = (resolved_base / filename).resolve()
    if not str(resolved_target).startswith(str(resolved_base) + os.sep):
        raise ValueError("Path escapes allowed project directory")
    return resolved_target


def atomic_write_json(file_path: Path, data: Any) -> None:
    file_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = file_path.with_name(f"{file_path.name}.{os.getpid()}.{int(time.time() * 1000)}.tmp")
    with open(tmp_path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
    os.replace(tmp_path, file_path)


def read_json_safe(file_path: Path, fallback: Any, quarantine_corrupt: bool = True) -> Any:
    if not file_path.exists():
        return fallback
    try:
        with open(file_path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (json.JSONDecodeError, OSError):
        if quarantine_corrupt and file_path.exists():
            try:
                backups_dir = _dirs()["backups"]
                backups_dir.mkdir(parents=True, exist_ok=True)
                stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                quarantine = safe_path(backups_dir, f"corrupt-{sanitize_id(file_path.stem)}-{stamp}.bak")
                shutil.copy2(file_path, quarantine)
            except Exception:
                pass
        return fallback


def init_storage() -> None:
    dirs = _dirs()
    for d in dirs.values():
        d.mkdir(parents=True, exist_ok=True)

    settings_file = dirs["root"] / "settings.json"
    if not settings_file.exists():
        atomic_write_json(settings_file, DEFAULT_SETTINGS)

    if not list(dirs["collections"].glob("*.json")):
        now = utc_now_iso()
        public_suite = {
            "id": "public-http-suite",
            "name": "Public HTTP Inspection Suite",
            "description": "Real external HTTP endpoints for verifying methods, JSON payloads, query parameters, and assertions.",
            "baseUrl": "{{base_url}}",
            "folders": [
                {"id": "folder-json", "name": "JSON Placeholder", "description": "Live REST resource endpoints"},
                {"id": "folder-httpbin", "name": "HTTP Inspection", "description": "Echo and status verification endpoints"},
            ],
            "requests": [
                {
                    "id": "req-list-users",
                    "name": "List Users",
                    "description": "Fetch user records from the live JSONPlaceholder REST endpoint.",
                    "folderId": "folder-json",
                    "method": "GET",
                    "url": "{{base_url}}/users",
                    "params": [{"id": "p-1", "key": "_limit", "value": "5", "enabled": True, "description": "Max records returned"}],
                    "headers": [{"id": "h-1", "key": "Accept", "value": "application/json", "enabled": True}],
                    "auth": {"type": "none"},
                    "body": {"mode": "none", "raw": "", "formRows": []},
                    "assertions": [
                        {"id": "a-1", "enabled": True, "type": "status_equals", "target": "status", "expected": "200"},
                        {"id": "a-2", "enabled": True, "type": "time_below", "target": "time", "expected": "4000"},
                        {"id": "a-3", "enabled": True, "type": "header_exists", "target": "content-type", "expected": ""},
                    ],
                    "testScript": "expect status == 200\nexpect header content-type contains json",
                    "updatedAt": now,
                },
                {
                    "id": "req-get-post",
                    "name": "Get Single Post",
                    "description": "Retrieve a specific post using the active environment user_id variable.",
                    "folderId": "folder-json",
                    "method": "GET",
                    "url": "{{base_url}}/posts/{{user_id}}",
                    "params": [],
                    "headers": [{"id": "h-2", "key": "Accept", "value": "application/json", "enabled": True}],
                    "auth": {"type": "none"},
                    "body": {"mode": "none", "raw": "", "formRows": []},
                    "assertions": [
                        {"id": "a-4", "enabled": True, "type": "status_equals", "target": "status", "expected": "200"},
                        {"id": "a-5", "enabled": True, "type": "json_exists", "target": "$.title", "expected": ""},
                    ],
                    "testScript": "expect status == 200\nexpect json $.id == 1",
                    "updatedAt": now,
                },
                {
                    "id": "req-create-post",
                    "name": "Create Post (JSON)",
                    "description": "Send a structured JSON payload via POST and verify the created resource.",
                    "folderId": "folder-json",
                    "method": "POST",
                    "url": "{{base_url}}/posts",
                    "params": [],
                    "headers": [
                        {"id": "h-3", "key": "Content-Type", "value": "application/json", "enabled": True},
                        {"id": "h-4", "key": "Accept", "value": "application/json", "enabled": True},
                    ],
                    "auth": {"type": "none"},
                    "body": {
                        "mode": "json",
                        "raw": json.dumps(
                            {
                                "title": "APIForge integration test",
                                "body": "Verifying live JSON POST execution and header serialization.",
                                "userId": 1,
                            },
                            indent=2,
                        ),
                        "formRows": [],
                    },
                    "assertions": [
                        {"id": "a-6", "enabled": True, "type": "status_equals", "target": "status", "expected": "201"},
                        {"id": "a-7", "enabled": True, "type": "json_equals", "target": "$.title", "expected": "APIForge integration test"},
                    ],
                    "testScript": "expect status == 201\nexpect json $.userId == 1",
                    "updatedAt": now,
                },
            ],
            "createdAt": now,
            "updatedAt": now,
        }
        mock_suite = {
            "id": "local-mock-suite",
            "name": "Local Mock Commerce API",
            "description": "Targets the isolated local Flask mock server without making external network calls.",
            "baseUrl": "{{mock_base_url}}",
            "folders": [{"id": "folder-mock-core", "name": "Mock Endpoints", "description": "Isolated local mock routes"}],
            "requests": [
                {
                    "id": "req-mock-health",
                    "name": "Mock Health Check",
                    "description": "Check local isolated mock server availability.",
                    "folderId": "folder-mock-core",
                    "method": "GET",
                    "url": "{{mock_base_url}}/health",
                    "params": [],
                    "headers": [{"id": "hm-1", "key": "Accept", "value": "application/json", "enabled": True}],
                    "auth": {"type": "none"},
                    "body": {"mode": "none", "raw": "", "formRows": []},
                    "assertions": [
                        {"id": "am-1", "enabled": True, "type": "status_equals", "target": "status", "expected": "200"},
