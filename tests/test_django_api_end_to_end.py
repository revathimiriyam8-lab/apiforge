"""End-to-end Django REST API tests covering every APIForge module."""
from __future__ import annotations

import json

from django.test import Client


def test_health_and_bootstrap(django_client: Client) -> None:
    health = django_client.get("/api/health")
    assert health.status_code == 200
    hdata = health.json()
    assert hdata["ok"] is True
    assert hdata["engine"] == "django-python"
    assert hdata["database"] == "none"

    boot = django_client.get("/api/bootstrap")
    assert boot.status_code == 200
    bdata = boot.json()
    assert "collections" in bdata and len(bdata["collections"]) >= 2
    assert "environments" in bdata and len(bdata["environments"]) >= 3
    assert "mocks" in bdata and len(bdata["mocks"]) >= 1
    assert bdata["settings"]["verifyTls"] is True


def test_collections_environments_docs_and_settings_crud(django_client: Client) -> None:
    # Create collection + input validation check
    bad = django_client.post("/api/collections", data=json.dumps({"name": "   "}), content_type="application/json")
    assert bad.status_code == 400

    created = django_client.post(
        "/api/collections",
        data=json.dumps({"id": "orders-api", "name": "Orders API", "description": "Orders", "folders": [], "requests": []}),
        content_type="application/json",
    )
    assert created.status_code == 200
    assert created.json()["id"] == "orders-api"

    # Docs save & read
    doc_put = django_client.put(
        "/api/docs/orders-api",
        data=json.dumps({"markdown": "# Orders Notes\nAll endpoints require TLS."}),
        content_type="application/json",
    )
    assert doc_put.status_code == 200
    doc_get = django_client.get("/api/docs/orders-api")
    assert "All endpoints require TLS." in doc_get.json()["markdown"]

    # Environment create & delete
    env_res = django_client.post(
        "/api/environments",
        data=json.dumps({"id": "staging", "name": "Staging", "kind": "custom", "baseUrl": "https://staging.example.com", "variables": []}),
        content_type="application/json",
    )
    assert env_res.status_code == 200
    assert django_client.delete("/api/environments/staging").json()["deleted"] is True

    # Settings validation & update
    bad_set = django_client.put("/api/settings", data=json.dumps({"defaultTimeoutMs": 50}), content_type="application/json")
    assert bad_set.status_code == 400

    ok_set = django_client.put("/api/settings", data=json.dumps({"theme": "light", "defaultTimeoutMs": 20000}), content_type="application/json")
    assert ok_set.status_code == 200
    assert ok_set.json()["theme"] == "light"


def test_execute_mock_history_redaction_and_ssrf_block(django_client: Client) -> None:
    # Execute isolated mock request with secret query param -> history must redact secret
    exec_res = django_client.post(
        "/api/execute",
        data=json.dumps(
            {
                "requestId": "e2e-mock-1",
                "method": "GET",
                "url": "/mock-server/demo-commerce/health",
                "params": [{"id": "p1", "key": "api_key", "value": "secret-val-999", "enabled": True}],
                "headers": [],
                "auth": {"type": "none"},
                "body": {"mode": "none", "raw": "", "formRows": []},
                "secretValues": ["secret-val-999"],
            }
        ),
        content_type="application/json",
    )
    assert exec_res.status_code == 200
    body = exec_res.json()
    assert body["response"]["status"] == 200
    assert body["response"]["targetType"] == "mock"
    assert "secret-val-999" not in body["historyEntry"]["resolvedUrl"]
    assert "REDACTED" in body["historyEntry"]["resolvedUrl"]

    # Execute blocked localhost request -> blocked_target
    blocked = django_client.post(
        "/api/execute",
        data=json.dumps({"method": "GET", "url": "http://127.0.0.1:8000/api/health"}),
        content_type="application/json",
    )
    assert blocked.status_code == 200
    assert blocked.json()["response"]["errorCategory"] == "blocked_target"


def test_json_schema_validation_curl_and_openapi_import_endpoints(django_client: Client) -> None:
    ok_schema = django_client.post(
        "/api/validate/json",
        data=json.dumps(
            {
                "payload": '{"title": "APIForge", "count": 3}',
                "schema": '{"type": "object", "required": ["title"], "properties": {"count": {"type": "integer"}}}',
            }
        ),
        content_type="application/json",
    )
    assert ok_schema.status_code == 200
    assert ok_schema.json()["valid"] is True

    bad_schema = django_client.post(
        "/api/validate/json",
        data=json.dumps(
            {
                "payload": '{"count": "not-an-int"}',
                "schema": '{"type": "object", "required": ["title"]}',
            }
        ),
        content_type="application/json",
    )
    assert bad_schema.status_code == 200
    assert bad_schema.json()["valid"] is False
    assert bad_schema.json()["errorType"] == "schema_mismatch"

    # cURL import
    curl_res = django_client.post(
        "/api/import/curl",
        data=json.dumps({"command": "curl -X POST 'https://api.example.com/v1/tasks?team=core' -H 'X-App: Forge' -d '{\"done\":false}'"}),
        content_type="application/json",
    )
    assert curl_res.status_code == 200
    cdata = curl_res.json()
    assert cdata["method"] == "POST"
    assert cdata["url"] == "https://api.example.com/v1/tasks"
    assert cdata["body"]["mode"] == "json"

    # OpenAPI YAML import
    openapi_yaml = """
openapi: 3.0.3
info:
  title: Inventory Service
  version: 1.0.0
servers:
  - url: https://inventory.example.com
paths:
  /skus/{id}:
    get:
      summary: Get SKU
      tags: [Catalog]
      responses:
        '200':
          description: OK
"""
    oa_res = django_client.post(
        "/api/import/openapi",
        data=json.dumps({"content": openapi_yaml}),
        content_type="application/json",
    )
    assert oa_res.status_code == 200
    oadata = oa_res.json()
    assert oadata["name"] == "Inventory Service"
    assert len(oadata["requests"]) == 1
    assert "{{id}}" in oadata["requests"][0]["url"]
