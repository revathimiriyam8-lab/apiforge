"""Automated tests for Python HTTPX request engine, auth, URL encoding, and SSRF security."""
from __future__ import annotations

import base64
from pathlib import Path

from studio.http_engine import build_final_url, build_headers_and_body, execute_http_request, is_blocked_ip
from studio.validators import ExecuteRequestModel


def test_ssrf_ip_blocks_private_loopback_metadata_and_cgnat() -> None:
    for ip in ("127.0.0.1", "10.0.0.1", "172.16.0.5", "192.168.1.25", "169.254.169.254", "100.64.0.1", "::1", "::ffff:127.0.0.1"):
        assert is_blocked_ip(ip) is True
    assert is_blocked_ip("93.184.216.34") is False


def test_http_engine_blocks_localhost_private_and_file_schemes(isolated_projects_dir: Path) -> None:
    for target in (
        "http://127.0.0.1:8000/api/bootstrap",
        "http://localhost:3000/",
        "http://169.254.169.254/latest/meta-data/",
        "file:///etc/passwd",
        "ftp://example.com/file",
    ):
        payload = ExecuteRequestModel(method="GET", url=target)
        res = execute_http_request(payload)
        assert res["ok"] is False
        assert res["errorCategory"] == "blocked_target"
        assert res["status"] is None


def test_query_encoding_and_api_key_in_query() -> None:
    payload = ExecuteRequestModel(
        method="GET",
        url="https://api.example.com/search",
        params=[
            {"id": "1", "key": "q", "value": "hello world & more", "enabled": True},
            {"id": "2", "key": "skip", "value": "no", "enabled": False},
        ],
        auth={"type": "apikey", "apiKeyName": "api_key", "apiKeyValue": "k123", "apiKeyIn": "query"},
    )
    final_url = build_final_url(payload)
    assert "q=hello+world+%26+more" in final_url
    assert "skip=" not in final_url
    assert "api_key=k123" in final_url


def test_authentication_headers_and_body_serialization() -> None:
    basic_payload = ExecuteRequestModel(
        method="POST",
        url="https://api.example.com/items",
        auth={"type": "basic", "username": "alice", "password": "secret"},
        body={"mode": "json", "raw": '{"ok": true}'},
    )
    headers, body_bytes, _ = build_headers_and_body(basic_payload)
    expected_b64 = base64.b64encode(b"alice:secret").decode("ascii")
    assert headers["Authorization"] == f"Basic {expected_b64}"
    assert headers["Content-Type"] == "application/json"
    assert body_bytes == b'{"ok": true}'

    bearer_payload = ExecuteRequestModel(
        method="GET",
        url="https://api.example.com/me",
        auth={"type": "bearer", "token": "tok_abc"},
    )
    b_headers, b_body, _ = build_headers_and_body(bearer_payload)
    assert b_headers["Authorization"] == "Bearer tok_abc"
    assert b_body is None

    form_payload = ExecuteRequestModel(
        method="POST",
        url="https://api.example.com/form",
        body={
            "mode": "urlencoded",
            "formRows": [{"id": "1", "key": "name", "value": "Ada Lovelace", "enabled": True}],
        },
    )
    f_headers, f_body, _ = build_headers_and_body(form_payload)
    assert f_headers["Content-Type"] == "application/x-www-form-urlencoded"
    assert f_body == b"name=Ada+Lovelace"


def test_execute_against_isolated_flask_mock_route(isolated_projects_dir: Path) -> None:
    payload = ExecuteRequestModel(
        method="GET",
        url="/mock-server/demo-commerce/users/99",
        headers=[{"id": "h1", "key": "Accept", "value": "application/json", "enabled": True}],
    )
    res = execute_http_request(payload)
    assert res["ok"] is True
    assert res["targetType"] == "mock"
    assert res["status"] == 200
    assert '"id": "99"' in res["body"]
