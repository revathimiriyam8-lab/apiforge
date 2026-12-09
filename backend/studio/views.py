"""
Django API views for APIForge Studio.
Every endpoint validates inputs with Pydantic / jsonschema and persists strictly to local JSON files.
"""
from __future__ import annotations

import json
import re
import time
import uuid
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from django.http import HttpRequest, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from pydantic import ValidationError

from . import auth_store, storage
from .curl_openapi import import_openapi_spec, parse_curl_command
from .http_engine import cancel_in_flight, execute_http_request
from .validators import (
    CollectionInputModel,
    EnvironmentInputModel,
    ExecuteRequestModel,
    MockServerInputModel,
    SettingsPatchModel,
    validate_json_and_schema,
)

SENSITIVE_QUERY_RE = re.compile(r"(key|token|secret|pass|auth|sig|jwt)", re.IGNORECASE)


def _parse_json_body(request: HttpRequest) -> Any:
    if not request.body:
        return {}
    try:
        return json.loads(request.body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"Invalid JSON request body: {exc}") from exc


def _validation_error_response(exc: ValidationError) -> JsonResponse:
    raw_errors = exc.errors()
    safe_details = [
        {"loc": list(err.get("loc", [])), "msg": str(err.get("msg", "Invalid value")), "type": str(err.get("type", "value_error"))}
        for err in raw_errors
    ]
    first = safe_details[0] if safe_details else {"loc": [], "msg": "Invalid input"}
    loc = ".".join(str(p) for p in first["loc"])
    msg = f"{loc}: {first['msg']}" if loc else first["msg"]
    return JsonResponse({"error": msg, "details": safe_details}, status=400)


def _sanitize_url_for_history(url: str, secrets: list[str], store_sensitive: bool) -> str:
    if store_sensitive:
        return url
    cleaned = url
    try:
        is_mock = cleaned.startswith("/mock-server/")
        parsed = urlparse(f"http://mock.apiforge.local{cleaned}" if is_mock else cleaned)
        pairs = parse_qsl(parsed.query, keep_blank_values=True)
        redacted_pairs = [
            (k, "[REDACTED]" if SENSITIVE_QUERY_RE.search(k) else v)
            for k, v in pairs
        ]
        rebuilt = parsed._replace(query=urlencode(redacted_pairs))
        cleaned = (f"{rebuilt.path}?{rebuilt.query}" if rebuilt.query else rebuilt.path) if is_mock else urlunparse(rebuilt)
    except Exception:
        pass

    for secret in secrets:
        if isinstance(secret, str) and len(secret) >= 4:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    return cleaned


def health_view(request: HttpRequest) -> JsonResponse:
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    return JsonResponse(
        {
            "ok": True,
            "engine": "django-python",
            "database": "none",
            "storageDir": "APIForgeProjects",
        }
    )


def bootstrap_view(request: HttpRequest) -> JsonResponse:
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        return JsonResponse(
            {
                "collections": storage.list_collections(),
                "environments": storage.list_environments(),
                "history": storage.list_history(),
                "mocks": storage.list_mocks(),
                "mockLogs": storage.list_mock_logs(),
                "settings": storage.get_settings(),
                "backups": storage.list_backups(),
            }
        )
    except Exception as exc:
        return JsonResponse({"error": f"Failed to load workspace: {exc}"}, status=500)


@csrf_exempt
def execute_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        raw = _parse_json_body(request)
        if not isinstance(raw, dict):
            return JsonResponse({"error": "Expected JSON object payload"}, status=400)

        cfg = storage.get_settings()
        raw.setdefault("requestId", f"req-{int(time.time() * 1000)}")
        raw.setdefault("timeoutMs", cfg.get("defaultTimeoutMs", 15000))
        raw.setdefault("followRedirects", cfg.get("followRedirects", True))
        raw.setdefault("maxRedirects", cfg.get("maxRedirects", 5))
        raw.setdefault("verifyTls", cfg.get("verifyTls", True))

        payload = ExecuteRequestModel.model_validate(raw)
        result = execute_http_request(payload)

        secrets = payload.secretValues or []
        store_sensitive = bool(cfg.get("storeSensitiveInHistory", False))
        history_entry = {
            "id": f"hist-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}",
            "method": payload.method,
            "url": payload.rawUrlTemplate or _sanitize_url_for_history(payload.url, secrets, store_sensitive),
            "resolvedUrl": _sanitize_url_for_history(result.get("finalUrl") or payload.url, secrets, store_sensitive),
            "targetType": result.get("targetType", "external"),
            "statusCode": result.get("status"),
            "statusText": result.get("statusText", ""),
            "durationMs": result.get("durationMs", 0),
            "sizeBytes": result.get("sizeBytes", 0),
            "timestamp": storage.utc_now_iso(),
            "collectionId": payload.collectionId,
            "requestId": payload.savedRequestId,
            "requestName": payload.requestName or "",
            "errorCategory": result.get("errorCategory"),
            "errorMessage": result.get("errorMessage"),
        }
        history = storage.append_history(history_entry)
        return JsonResponse({"response": result, "historyEntry": history_entry, "history": history})
    except ValidationError as exc:
        return _validation_error_response(exc)
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    except Exception as exc:
        return JsonResponse({"error": f"Execution error: {exc}"}, status=500)


@csrf_exempt
def cancel_execute_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        raw = _parse_json_body(request)
        req_id = str(raw.get("requestId", "")).strip() if isinstance(raw, dict) else ""
        cancelled = cancel_in_flight(req_id) if req_id else False
        return JsonResponse({"cancelled": cancelled})
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)


@csrf_exempt
def collections_view(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        return JsonResponse(storage.list_collections(), safe=False)
    if request.method == "POST":
        try:
            raw = _parse_json_body(request)
            model = CollectionInputModel.model_validate(raw)
            data = model.model_dump()
            data["id"] = data.get("id") or f"col-{int(time.time() * 1000)}"
            saved = storage.save_collection(data)
            return JsonResponse(saved)
        except ValidationError as exc:
            return _validation_error_response(exc)
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def collection_detail_view(request: HttpRequest, col_id: str) -> JsonResponse:
    if request.method == "PUT":
        try:
            raw = _parse_json_body(request)
            model = CollectionInputModel.model_validate(raw)
            data = model.model_dump()
            data["id"] = col_id
            saved = storage.save_collection(data)
            return JsonResponse(saved)
        except ValidationError as exc:
            return _validation_error_response(exc)
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    if request.method == "DELETE":
        try:
            deleted = storage.delete_collection(col_id)
            return JsonResponse({"deleted": deleted})
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def environments_view(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        return JsonResponse(storage.list_environments(), safe=False)
    if request.method == "POST":
        try:
            raw = _parse_json_body(request)
            model = EnvironmentInputModel.model_validate(raw)
            data = model.model_dump()
            data["id"] = data.get("id") or f"env-{int(time.time() * 1000)}"
            saved = storage.save_environment(data)
            return JsonResponse(saved)
        except ValidationError as exc:
            return _validation_error_response(exc)
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def environment_detail_view(request: HttpRequest, env_id: str) -> JsonResponse:
    if request.method == "PUT":
        try:
            raw = _parse_json_body(request)
            model = EnvironmentInputModel.model_validate(raw)
            data = model.model_dump()
            data["id"] = env_id
            saved = storage.save_environment(data)
            return JsonResponse(saved)
        except ValidationError as exc:
            return _validation_error_response(exc)
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    if request.method == "DELETE":
        try:
            deleted = storage.delete_environment(env_id)
            return JsonResponse({"deleted": deleted})
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def history_view(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        return JsonResponse(storage.list_history(), safe=False)
    if request.method == "DELETE":
        storage.clear_history()
        return JsonResponse({"cleared": True})
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def doc_detail_view(request: HttpRequest, col_id: str) -> JsonResponse:
    if request.method == "GET":
        try:
            return JsonResponse(storage.get_doc_page(col_id))
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    if request.method == "PUT":
        try:
            raw = _parse_json_body(request)
            markdown = str(raw.get("markdown", "")) if isinstance(raw, dict) else ""
            return JsonResponse(storage.save_doc_page(col_id, markdown))
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def mocks_view(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        return JsonResponse(storage.list_mocks(), safe=False)
    if request.method == "PUT":
        try:
            raw = _parse_json_body(request)
            if not isinstance(raw, list):
                return JsonResponse({"error": "Expected array of mock server configurations"}, status=400)
            validated = [MockServerInputModel.model_validate(item).model_dump() for item in raw]
            saved = storage.save_mocks(validated)
            return JsonResponse(saved, safe=False)
        except ValidationError as exc:
            return _validation_error_response(exc)
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def mock_logs_view(request: HttpRequest) -> JsonResponse:
    server_id = request.GET.get("serverId") or None
    if request.method == "GET":
        return JsonResponse(storage.list_mock_logs(server_id), safe=False)
    if request.method == "DELETE":
        storage.clear_mock_logs(server_id)
        return JsonResponse({"cleared": True})
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def settings_view(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        return JsonResponse(storage.get_settings())
    if request.method == "PUT":
        try:
            raw = _parse_json_body(request)
            patch = SettingsPatchModel.model_validate(raw).model_dump(exclude_none=True)
            saved = storage.save_settings(patch)
            return JsonResponse(saved)
        except ValidationError as exc:
            return _validation_error_response(exc)
        except ValueError as exc:
            return JsonResponse({"error": str(exc)}, status=400)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def backups_view(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        return JsonResponse(storage.list_backups(), safe=False)
    if request.method == "POST":
        try:
            return JsonResponse(storage.create_backup())
        except Exception as exc:
            return JsonResponse({"error": f"Backup creation failed: {exc}"}, status=500)
    return JsonResponse({"error": "Method not allowed"}, status=405)


@csrf_exempt
def backup_restore_view(request: HttpRequest, backup_id: str) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        restored = storage.restore_backup(backup_id)
        return JsonResponse(
            {
                "restored": restored,
                "collections": storage.list_collections(),
                "environments": storage.list_environments(),
                "mocks": storage.list_mocks(),
                "settings": storage.get_settings(),
            }
        )
    except FileNotFoundError as exc:
        return JsonResponse({"error": str(exc)}, status=404)
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)


@csrf_exempt
def validate_json_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        raw = _parse_json_body(request)
        if not isinstance(raw, dict):
            return JsonResponse({"error": "Expected JSON object with 'payload' field"}, status=400)
        payload_text = str(raw.get("payload", ""))
        schema_text = raw.get("schema")
        result = validate_json_and_schema(payload_text, str(schema_text) if schema_text is not None else None)
        return JsonResponse(result)
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)


@csrf_exempt
def import_openapi_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        raw = _parse_json_body(request)
        spec_text = str(raw.get("content", "")) if isinstance(raw, dict) else ""
        col = import_openapi_spec(spec_text)
        saved = storage.save_collection(col)
        return JsonResponse(saved)
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)


@csrf_exempt
def import_curl_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        raw = _parse_json_body(request)
        curl_text = str(raw.get("command", "")) if isinstance(raw, dict) else ""
        parsed = parse_curl_command(curl_text)
        return JsonResponse(parsed)
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)


def _extract_bearer_token(request: HttpRequest) -> str | None:
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        token = header[7:].strip()
        return token or None
    return None


def auth_status_view(request: HttpRequest) -> JsonResponse:
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    token = _extract_bearer_token(request)
    return JsonResponse(auth_store.get_auth_status(token))


@csrf_exempt
def auth_register_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        raw = _parse_json_body(request)
        if not isinstance(raw, dict):
            return JsonResponse({"error": "Expected JSON object payload"}, status=400)
        name = str(raw.get("name", ""))
        email = str(raw.get("email", ""))
        password = str(raw.get("password", ""))
        user, token = auth_store.register_user(name, email, password)
        return JsonResponse({"authenticated": True, "hasUsers": True, "user": user, "token": token}, status=201)
    except FileExistsError as exc:
        return JsonResponse({"error": str(exc)}, status=409)
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)


@csrf_exempt
def auth_login_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    try:
        raw = _parse_json_body(request)
        if not isinstance(raw, dict):
            return JsonResponse({"error": "Expected JSON object payload"}, status=400)
        email = str(raw.get("email", ""))
        password = str(raw.get("password", ""))
        result = auth_store.authenticate_user(email, password)
        if not result:
            return JsonResponse({"error": "Invalid email or password."}, status=401)
        user, token = result
        return JsonResponse({"authenticated": True, "hasUsers": True, "user": user, "token": token})
    except ValueError as exc:
        return JsonResponse({"error": str(exc)}, status=400)


@csrf_exempt
def auth_logout_view(request: HttpRequest) -> JsonResponse:
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    token = _extract_bearer_token(request)
    auth_store.revoke_session(token)
    return JsonResponse({"loggedOut": True})
