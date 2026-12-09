"""
Tests for local JSON authentication (scrypt password hashing, in-memory Bearer sessions, zero database).
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from django.test import Client

from studio import auth_store


def test_local_auth_lifecycle_and_scrypt_storage(isolated_projects_dir: Path):
    auth_store.clear_all_sessions_for_test()
    client = Client()

    # Initially no users exist
    res = client.get("/api/auth/status")
    assert res.status_code == 200
    body = res.json()
    assert body["authenticated"] is False
    assert body["hasUsers"] is False
    assert body["user"] is None

    # Register a local user
    reg = client.post(
        "/api/auth/register",
        data=json.dumps({"name": "Dana Dev", "email": "dana@apiforge.local", "password": "strong-password-99"}),
        content_type="application/json",
    )
    assert reg.status_code == 201
    reg_body = reg.json()
    assert reg_body["authenticated"] is True
    assert reg_body["user"]["email"] == "dana@apiforge.local"
    token = reg_body["token"]
    assert isinstance(token, str) and len(token) >= 24

    # Verify password is never stored in plaintext on disk
    users_file = isolated_projects_dir / "auth" / "users.json"
    assert users_file.exists()
    raw_disk = users_file.read_text(encoding="utf-8")
    assert "strong-password-99" not in raw_disk
    assert "scrypt$" in raw_disk

    # Duplicate registration must be rejected with 409
    dup = client.post(
        "/api/auth/register",
        data=json.dumps({"name": "Dana Two", "email": "DANA@apiforge.local", "password": "another-password"}),
        content_type="application/json",
    )
    assert dup.status_code == 409

    # Valid Bearer token authenticates status check
    st = client.get("/api/auth/status", HTTP_AUTHORIZATION=f"Bearer {token}")
    assert st.status_code == 200
    st_body = st.json()
    assert st_body["authenticated"] is True
    assert st_body["hasUsers"] is True
    assert st_body["user"]["name"] == "Dana Dev"

    # Logout revokes in-memory token
    lo = client.post("/api/auth/logout", HTTP_AUTHORIZATION=f"Bearer {token}")
    assert lo.status_code == 200
    assert lo.json()["loggedOut"] is True

    st_after = client.get("/api/auth/status", HTTP_AUTHORIZATION=f"Bearer {token}")
    assert st_after.status_code == 200
    assert st_after.json()["authenticated"] is False
    assert st_after.json()["hasUsers"] is True

    # Wrong password returns 401
    bad_login = client.post(
        "/api/auth/login",
        data=json.dumps({"email": "dana@apiforge.local", "password": "wrong-password"}),
        content_type="application/json",
    )
    assert bad_login.status_code == 401

    # Correct password returns new valid token
    ok_login = client.post(
        "/api/auth/login",
        data=json.dumps({"email": "dana@apiforge.local", "password": "strong-password-99"}),
        content_type="application/json",
    )
    assert ok_login.status_code == 200
    new_token = ok_login.json()["token"]
    assert new_token != token
    st_final = client.get("/api/auth/status", HTTP_AUTHORIZATION=f"Bearer {new_token}")
    assert st_final.json()["authenticated"] is True
