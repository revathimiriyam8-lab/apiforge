"""Automated tests for the isolated Flask Mock API Server service."""
from __future__ import annotations

import json
from pathlib import Path

from mock_service.app import create_mock_app
from studio import storage


def test_flask_mock_routes_params_and_redacted_logging(isolated_projects_dir: Path) -> None:
    storage.init_storage()
    app = create_mock_app(isolated_projects_dir)
    client = app.test_client()

    health = client.get("/health")
    assert health.status_code == 200
    assert health.get_json()["service"] == "apiforge-flask-mock"

    resp = client.get(
        "/mock-server/demo-commerce/users/42",
        headers={"Authorization": "Bearer super-secret-token", "X-Trace": "check-1"},
    )
    assert resp.status_code == 200
    data = json.loads(resp.get_data(as_text=True))
    assert data["id"] == "42"

    logs = storage.list_mock_logs("demo-commerce")
    assert len(logs) >= 1
    assert logs[0]["headers"].get("Authorization") == "[REDACTED]"
    assert logs[0]["headers"].get("X-Trace") == "check-1"
    assert logs[0]["statusCode"] == 200


def test_flask_mock_stopped_server_returns_503_and_unmatched_returns_404(isolated_projects_dir: Path) -> None:
    storage.init_storage()
    app = create_mock_app(isolated_projects_dir)
    client = app.test_client()

    missing = client.get("/mock-server/demo-commerce/does-not-exist")
    assert missing.status_code == 404

    mocks = storage.list_mocks()
    mocks[0]["running"] = False
    storage.save_mocks(mocks)

    stopped = client.get("/mock-server/demo-commerce/health")
    assert stopped.status_code == 503


def test_flask_mock_query_and_header_matching(isolated_projects_dir: Path) -> None:
    storage.init_storage()
    mocks = storage.list_mocks()
    mocks[0]["routes"].insert(
        0,
        {
            "id": "mr-vip",
            "name": "VIP Only",
            "method": "GET",
            "path": "/vip",
            "statusCode": 200,
            "delayMs": 0,
            "headers": [],
            "body": '{"tier": "vip"}',
            "matchQueryKey": "plan",
            "matchQueryValue": "pro",
            "matchHeaderKey": "X-Tier",
            "matchHeaderValue": "gold",
            "enabled": True,
        },
    )
    storage.save_mocks(mocks)

    app = create_mock_app(isolated_projects_dir)
    client = app.test_client()

    assert client.get("/mock-server/demo-commerce/vip").status_code == 404
    ok = client.get("/mock-server/demo-commerce/vip?plan=pro", headers={"X-Tier": "gold"})
    assert ok.status_code == 200
    assert json.loads(ok.get_data(as_text=True))["tier"] == "vip"
