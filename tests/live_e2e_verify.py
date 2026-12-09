"""
Live end-to-end verification script against http://127.0.0.1:3000.
Verifies Django API proxy, Flask isolated mock service, SSRF guardrails, JSON validation, and local JSON auth.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import httpx

BASE = "http://127.0.0.1:3000"
USERS_FILE = Path("APIForgeProjects/auth/users.json")


def cleanup_test_user(email: str) -> None:
    if not USERS_FILE.exists():
        return
    try:
        users = json.loads(USERS_FILE.read_text(encoding="utf-8"))
        if isinstance(users, list):
            filtered = [u for u in users if str(u.get("email", "")).lower() != email.lower()]
            if filtered:
                USERS_FILE.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
            else:
                USERS_FILE.unlink(missing_ok=True)
    except Exception:
        pass


def main() -> int:
    test_email = "e2e-check@apiforge.local"
    cleanup_test_user(test_email)

    with httpx.Client(base_url=BASE, timeout=15.0) as client:
        # 1. Health check (Django primary)
        r = client.get("/api/health")
        assert r.status_code == 200, f"Health failed: {r.status_code} {r.text}"
        health = r.json()
        assert health.get("ok") is True and health.get("database") == "none", health
        print(f"[OK] /api/health -> engine={health.get('engine')} database={health.get('database')}")

        # 2. Bootstrap workspace
        r = client.get("/api/bootstrap")
        assert r.status_code == 200
        boot = r.json()
        assert isinstance(boot.get("collections"), list) and len(boot["collections"]) >= 1
        print(f"[OK] /api/bootstrap -> {len(boot['collections'])} collections, {len(boot['mocks'])} mocks")

        # 3. Local Auth Register -> Status -> Logout -> Bad Login -> Good Login -> Logout
        r = client.post(
            "/api/auth/register",
            json={"name": "E2E Tester", "email": test_email, "password": "verify-password-123"},
        )
        assert r.status_code == 201, f"Register failed: {r.status_code} {r.text}"
        token = r.json()["token"]

        r = client.get("/api/auth/status", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 200 and r.json()["authenticated"] is True

        r = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 200 and r.json()["loggedOut"] is True

        r = client.get("/api/auth/status", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 200 and r.json()["authenticated"] is False

        r = client.post("/api/auth/login", json={"email": test_email, "password": "wrong"})
        assert r.status_code == 401

        r = client.post("/api/auth/login", json={"email": test_email, "password": "verify-password-123"})
        assert r.status_code == 200
        token2 = r.json()["token"]
        client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token2}"})
        print("[OK] /api/auth/* -> register, Bearer status, logout, 401 rejection, login")

        # 4. Isolated Flask Mock Service direct
        r = client.get("/mock-server/demo-commerce/health")
        assert r.status_code == 200, f"Flask mock failed: {r.status_code} {r.text}"
        print(f"[OK] /mock-server/demo-commerce/health -> {r.status_code}")

        # 5. Execute local mock via /api/execute
        r = client.post(
            "/api/execute",
            json={
                "requestId": "e2e-mock-1",
                "method": "GET",
                "url": "/mock-server/demo-commerce/health",
                "params": [],
                "headers": [],
                "auth": {"type": "none"},
                "body": {"mode": "none", "raw": "", "formRows": []},
            },
        )
        assert r.status_code == 200
        exec_res = r.json()["response"]
        assert exec_res["targetType"] == "mock" and exec_res["status"] == 200
        print(f"[OK] /api/execute (mock) -> status={exec_res['status']} duration={exec_res['durationMs']}ms")

        # 6. Execute SSRF target blocked
        r = client.post(
            "/api/execute",
            json={
                "requestId": "e2e-ssrf-1",
                "method": "GET",
                "url": "http://127.0.0.1:8081/api/health",
                "params": [],
                "headers": [],
                "auth": {"type": "none"},
                "body": {"mode": "none", "raw": "", "formRows": []},
            },
        )
        assert r.status_code == 200
        ssrf_res = r.json()["response"]
        assert ssrf_res["ok"] is False and ssrf_res["errorCategory"] == "blocked_target"
        print(f"[OK] /api/execute (loopback SSRF guard) -> blocked_target")

        # 7. JSON Schema validation
        r = client.post(
            "/api/validate/json",
            json={
                "payload": '{"id": 12, "name": "Widget"}',
                "schema": '{"type": "object", "required": ["id", "name"], "properties": {"id": {"type": "integer"}}}',
            },
        )
        assert r.status_code == 200 and r.json()["valid"] is True
        print("[OK] /api/validate/json -> schema valid")

        # 8. Frontend HTML root loads cleanly
        r = client.get("/")
        assert r.status_code == 200 and "APIForge" in r.text
        print("[OK] GET / -> HTML shell served")

    cleanup_test_user(test_email)
    print("ALL LIVE E2E CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
