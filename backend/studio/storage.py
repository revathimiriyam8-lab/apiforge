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
                        {"id": "am-2", "enabled": True, "type": "json_equals", "target": "$.status", "expected": "ok"},
                    ],
                    "testScript": "expect status == 200\nexpect json $.isolated == true",
                    "updatedAt": now,
                },
                {
                    "id": "req-mock-users",
                    "name": "Mock List Accounts",
                    "description": "Returns structured account fixtures from the isolated Flask mock server.",
                    "folderId": "folder-mock-core",
                    "method": "GET",
                    "url": "{{mock_base_url}}/users",
                    "params": [{"id": "pm-1", "key": "role", "value": "engineer", "enabled": True}],
                    "headers": [{"id": "hm-2", "key": "Accept", "value": "application/json", "enabled": True}],
                    "auth": {"type": "none"},
                    "body": {"mode": "none", "raw": "", "formRows": []},
                    "assertions": [
                        {"id": "am-3", "enabled": True, "type": "status_equals", "target": "status", "expected": "200"},
                        {"id": "am-4", "enabled": True, "type": "json_exists", "target": "$.data", "expected": ""},
                    ],
                    "testScript": "expect status == 200\nexpect time < 500",
                    "updatedAt": now,
                },
            ],
            "createdAt": now,
            "updatedAt": now,
        }
        atomic_write_json(safe_path(dirs["collections"], f"{public_suite['id']}.json"), public_suite)
        atomic_write_json(safe_path(dirs["collections"], f"{mock_suite['id']}.json"), mock_suite)

    if not list(dirs["environments"].glob("*.json")):
        now = utc_now_iso()
        envs = [
            {
                "id": "development",
                "name": "Development",
                "kind": "development",
                "baseUrl": "https://jsonplaceholder.typicode.com",
                "variables": [
                    {"id": "ev-1", "key": "base_url", "value": "https://jsonplaceholder.typicode.com", "enabled": True, "secret": False},
                    {"id": "ev-2", "key": "httpbin_url", "value": "https://httpbin.org", "enabled": True, "secret": False},
                    {"id": "ev-3", "key": "mock_base_url", "value": "/mock-server/demo-commerce", "enabled": True, "secret": False},
                    {"id": "ev-4", "key": "user_id", "value": "1", "enabled": True, "secret": False},
                    {"id": "ev-5", "key": "api_token", "value": "local-dev-placeholder-token", "enabled": True, "secret": True},
                ],
                "updatedAt": now,
            },
            {
                "id": "testing",
                "name": "Testing",
                "kind": "testing",
                "baseUrl": "https://httpbin.org",
                "variables": [
                    {"id": "ev-10", "key": "base_url", "value": "https://jsonplaceholder.typicode.com", "enabled": True, "secret": False},
                    {"id": "ev-11", "key": "httpbin_url", "value": "https://httpbin.org", "enabled": True, "secret": False},
                    {"id": "ev-12", "key": "mock_base_url", "value": "/mock-server/demo-commerce", "enabled": True, "secret": False},
                    {"id": "ev-13", "key": "user_id", "value": "2", "enabled": True, "secret": False},
                ],
                "updatedAt": now,
            },
            {
                "id": "production",
                "name": "Production",
                "kind": "production",
                "baseUrl": "https://api.github.com",
                "variables": [
                    {"id": "ev-20", "key": "base_url", "value": "https://api.github.com", "enabled": True, "secret": False},
                    {"id": "ev-21", "key": "httpbin_url", "value": "https://httpbin.org", "enabled": True, "secret": False},
                    {"id": "ev-22", "key": "mock_base_url", "value": "/mock-server/demo-commerce", "enabled": True, "secret": False},
                    {"id": "ev-23", "key": "user_id", "value": "octocat", "enabled": True, "secret": False},
                ],
                "updatedAt": now,
            },
        ]
        for env in envs:
            atomic_write_json(safe_path(dirs["environments"], f"{env['id']}.json"), env)

    mocks_file = dirs["mocks"] / "mocks.json"
    if not mocks_file.exists():
        now = utc_now_iso()
        atomic_write_json(
            mocks_file,
            [
                {
                    "id": "demo-commerce",
                    "name": "Commerce Sandbox Mock",
                    "description": "Isolated local Flask mock endpoints for testing account lookups and order creation offline.",
                    "running": True,
                    "routes": [
                        {
                            "id": "mr-1",
                            "name": "Health Check",
                            "method": "GET",
                            "path": "/health",
                            "statusCode": 200,
                            "delayMs": 20,
                            "headers": [{"id": "mrh-1", "key": "X-Mock-Service", "value": "demo-commerce", "enabled": True}],
                            "body": json.dumps({"status": "ok", "isolated": True, "service": "Commerce Sandbox Mock"}, indent=2),
                            "enabled": True,
                        },
                        {
                            "id": "mr-2",
                            "name": "List Accounts",
                            "method": "GET",
                            "path": "/users",
                            "statusCode": 200,
                            "delayMs": 30,
                            "headers": [{"id": "mrh-2", "key": "Cache-Control", "value": "no-store", "enabled": True}],
                            "body": json.dumps(
                                {
                                    "data": [
                                        {"id": 101, "name": "Elena Rostova", "role": "engineer", "active": True},
                                        {"id": 102, "name": "Marcus Vance", "role": "architect", "active": True},
                                    ],
                                    "meta": {"total": 2, "source": "flask-mock"},
                                },
                                indent=2,
                            ),
                            "enabled": True,
                        },
                        {
                            "id": "mr-3",
                            "name": "Get Account by ID",
                            "method": "GET",
                            "path": "/users/:id",
                            "statusCode": 200,
                            "delayMs": 25,
                            "headers": [],
                            "body": json.dumps({"id": "{{$param.id}}", "name": "Account {{$param.id}}", "role": "engineer"}, indent=2),
                            "enabled": True,
                        },
                    ],
                    "createdAt": now,
                    "updatedAt": now,
                }
            ],
        )

    history_file = dirs["history"] / "history.json"
    if not history_file.exists():
        atomic_write_json(history_file, [])

    mock_logs_file = dirs["mocks"] / "request-logs.json"
    if not mock_logs_file.exists():
        atomic_write_json(mock_logs_file, [])


# Collections
def list_collections() -> list[dict[str, Any]]:
    init_storage()
    col_dir = _dirs()["collections"]
    items: list[dict[str, Any]] = []
    for fp in col_dir.glob("*.json"):
        data = read_json_safe(fp, None)
        if isinstance(data, dict) and data.get("id"):
            items.append(data)
    items.sort(key=lambda c: str(c.get("name", "")).lower())
    return items


def save_collection(col: dict[str, Any]) -> dict[str, Any]:
    init_storage()
    safe_id = sanitize_id(col["id"])
    now = utc_now_iso()
    record = {
        **col,
        "id": safe_id,
        "folders": col.get("folders") or [],
        "requests": col.get("requests") or [],
        "createdAt": col.get("createdAt") or now,
        "updatedAt": now,
    }
    atomic_write_json(safe_path(_dirs()["collections"], f"{safe_id}.json"), record)
    return record


def delete_collection(col_id: str) -> bool:
    init_storage()
    safe_id = sanitize_id(col_id)
    fp = safe_path(_dirs()["collections"], f"{safe_id}.json")
    if fp.exists():
        fp.unlink()
        return True
    return False


# Environments
def list_environments() -> list[dict[str, Any]]:
    init_storage()
    env_dir = _dirs()["environments"]
    items: list[dict[str, Any]] = []
    for fp in env_dir.glob("*.json"):
        data = read_json_safe(fp, None)
        if isinstance(data, dict) and data.get("id"):
            items.append(data)
    items.sort(key=lambda e: str(e.get("name", "")).lower())
    return items


def save_environment(env: dict[str, Any]) -> dict[str, Any]:
    init_storage()
    safe_id = sanitize_id(env["id"])
    record = {
        **env,
        "id": safe_id,
        "variables": env.get("variables") or [],
        "updatedAt": utc_now_iso(),
    }
    atomic_write_json(safe_path(_dirs()["environments"], f"{safe_id}.json"), record)
    return record


def delete_environment(env_id: str) -> bool:
    init_storage()
    safe_id = sanitize_id(env_id)
    fp = safe_path(_dirs()["environments"], f"{safe_id}.json")
    if fp.exists():
        fp.unlink()
        return True
    return False


# History
def list_history() -> list[dict[str, Any]]:
    init_storage()
    data = read_json_safe(_dirs()["history"] / "history.json", [])
    return data if isinstance(data, list) else []


def append_history(entry: dict[str, Any]) -> list[dict[str, Any]]:
    init_storage()
    cfg = get_settings()
    max_entries = max(10, min(int(cfg.get("maxHistoryEntries", 200)), 1000))
    current = list_history()
    updated = [entry, *current][:max_entries]
    atomic_write_json(_dirs()["history"] / "history.json", updated)
    return updated


def clear_history() -> None:
    init_storage()
    atomic_write_json(_dirs()["history"] / "history.json", [])


# Documentation
def get_doc_page(collection_id: str) -> dict[str, Any]:
    init_storage()
    safe_id = sanitize_id(collection_id)
    fp = safe_path(_dirs()["documentation"], f"{safe_id}.json")
    return read_json_safe(fp, {"collectionId": safe_id, "markdown": "", "updatedAt": utc_now_iso()})


def save_doc_page(collection_id: str, markdown: str) -> dict[str, Any]:
    init_storage()
    safe_id = sanitize_id(collection_id)
    page = {"collectionId": safe_id, "markdown": markdown, "updatedAt": utc_now_iso()}
    atomic_write_json(safe_path(_dirs()["documentation"], f"{safe_id}.json"), page)
    return page


# Mocks
def list_mocks() -> list[dict[str, Any]]:
    init_storage()
    data = read_json_safe(_dirs()["mocks"] / "mocks.json", [])
    return data if isinstance(data, list) else []


def save_mocks(mocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    init_storage()
    now = utc_now_iso()
    cleaned = [{**m, "id": sanitize_id(m["id"]), "updatedAt": now} for m in mocks]
    atomic_write_json(_dirs()["mocks"] / "mocks.json", cleaned)
    return cleaned


def list_mock_logs(server_id: str | None = None) -> list[dict[str, Any]]:
    init_storage()
    logs = read_json_safe(_dirs()["mocks"] / "request-logs.json", [])
    if not isinstance(logs, list):
        return []
    if server_id:
        return [l for l in logs if l.get("serverId") == server_id]
    return logs


def append_mock_log(log_entry: dict[str, Any]) -> None:
    init_storage()
    logs = list_mock_logs()
    updated = [log_entry, *logs][:200]
    atomic_write_json(_dirs()["mocks"] / "request-logs.json", updated)


def clear_mock_logs(server_id: str | None = None) -> None:
    init_storage()
    if not server_id:
        atomic_write_json(_dirs()["mocks"] / "request-logs.json", [])
        return
    logs = list_mock_logs()
    atomic_write_json(_dirs()["mocks"] / "request-logs.json", [l for l in logs if l.get("serverId") != server_id])


# Settings
def get_settings() -> dict[str, Any]:
    init_storage()
    stored = read_json_safe(_dirs()["root"] / "settings.json", {})
    if not isinstance(stored, dict):
        stored = {}
    return {**DEFAULT_SETTINGS, **stored, "projectDir": "APIForgeProjects"}


def save_settings(partial: dict[str, Any]) -> dict[str, Any]:
    init_storage()
    current = get_settings()
    merged = {**current, **partial}
    merged["defaultTimeoutMs"] = max(1000, min(int(merged.get("defaultTimeoutMs", 15000)), 120000))
    merged["maxRedirects"] = max(0, min(int(merged.get("maxRedirects", 5)), 15))
    merged["maxHistoryEntries"] = max(10, min(int(merged.get("maxHistoryEntries", 200)), 1000))
    merged["theme"] = "light" if merged.get("theme") == "light" else "dark"
    merged["verifyTls"] = bool(merged.get("verifyTls", True))
    merged["followRedirects"] = bool(merged.get("followRedirects", True))
    merged["storeSensitiveInHistory"] = bool(merged.get("storeSensitiveInHistory", False))
    merged["projectDir"] = "APIForgeProjects"
    atomic_write_json(_dirs()["root"] / "settings.json", merged)
    return merged


# Backups & Recovery
def list_backups() -> list[dict[str, Any]]:
    init_storage()
    bdir = _dirs()["backups"]
    records: list[dict[str, Any]] = []
    for fp in bdir.glob("*.json"):
        data = read_json_safe(fp, {}, quarantine_corrupt=False)
        if not isinstance(data, dict) or data.get("schema") != "apiforge-backup-v1":
            continue
        stat = fp.stat()
        records.append(
            {
                "id": fp.stem,
                "filename": fp.name,
                "createdAt": data.get("createdAt") or datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat().replace("+00:00", "Z"),
                "sizeBytes": stat.st_size,
                "collectionsCount": len(data.get("collections") or []),
                "environmentsCount": len(data.get("environments") or []),
                "mocksCount": len(data.get("mocks") or []),
            }
        )
    records.sort(key=lambda r: r["createdAt"], reverse=True)
    return records


def create_backup() -> dict[str, Any]:
    init_storage()
    created_at = utc_now_iso()
    stamp = created_at.replace(":", "-").replace(".", "-")
    backup_id = sanitize_id(f"backup-{stamp}")
    filename = f"{backup_id}.json"

    collections = list_collections()
    environments = list_environments()
    mocks = list_mocks()
    cfg = get_settings()

    snapshot = {
        "schema": "apiforge-backup-v1",
        "createdAt": created_at,
        "collections": collections,
        "environments": environments,
        "mocks": mocks,
        "settings": cfg,
    }
    fp = safe_path(_dirs()["backups"], filename)
    atomic_write_json(fp, snapshot)
    stat = fp.stat()
    return {
        "id": backup_id,
        "filename": filename,
        "createdAt": created_at,
        "sizeBytes": stat.st_size,
        "collectionsCount": len(collections),
        "environmentsCount": len(environments),
        "mocksCount": len(mocks),
    }


def restore_backup(backup_id: str) -> dict[str, Any]:
    init_storage()
    safe_id = sanitize_id(backup_id)
    fp = safe_path(_dirs()["backups"], f"{safe_id}.json")
    if not fp.exists():
        raise FileNotFoundError("Backup file not found")

    snapshot = read_json_safe(fp, {}, quarantine_corrupt=False)
    if not isinstance(snapshot, dict) or snapshot.get("schema") != "apiforge-backup-v1":
        raise ValueError("Invalid backup file schema")

    collections = snapshot.get("collections") if isinstance(snapshot.get("collections"), list) else []
    environments = snapshot.get("environments") if isinstance(snapshot.get("environments"), list) else []
    mocks = snapshot.get("mocks") if isinstance(snapshot.get("mocks"), list) else []

    for f in _dirs()["collections"].glob("*.json"):
        f.unlink()
    for col in collections:
        save_collection(col)

    for f in _dirs()["environments"].glob("*.json"):
        f.unlink()
    for env in environments:
        save_environment(env)

    save_mocks(mocks)
    if isinstance(snapshot.get("settings"), dict):
        save_settings(snapshot["settings"])

    return {
        "collections": len(collections),
        "environments": len(environments),
        "mocks": len(mocks),
    }
