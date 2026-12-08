"""
Database-free local JSON user account & in-memory session store for APIForge.
Uses hashlib.scrypt with random salts and constant-time hmac.compare_digest.
Session tokens live strictly in server memory (never written to disk).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from pathlib import Path
from typing import Any

from . import storage

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32
SESSION_TTL_SECONDS = 12 * 60 * 60

_AUTH_LOCK = threading.Lock()
# token -> {"userId": str, "expiresAt": float}
_SESSIONS: dict[str, dict[str, Any]] = {}


def _auth_users_path() -> Path:
    root = storage.get_project_root()
    auth_dir = (root / "auth").resolve()
    if not str(auth_dir).startswith(str(root)):
        raise ValueError("Path traversal blocked.")
    auth_dir.mkdir(parents=True, exist_ok=True)
    return auth_dir / "users.json"


def _load_users_unlocked() -> list[dict[str, Any]]:
    path = _auth_users_path()
    if not path.exists():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(raw, list):
            return [u for u in raw if isinstance(u, dict) and u.get("email") and u.get("passwordHash")]
    except (OSError, json.JSONDecodeError):
        pass
    return []


def _save_users_unlocked(users: list[dict[str, Any]]) -> None:
    path = _auth_users_path()
    tmp_path = path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(users, indent=2), encoding="utf-8")
    os.replace(tmp_path, path)


def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return f"scrypt${salt.hex()}${derived.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    try:
        salt = bytes.fromhex(parts[1])
        expected = bytes.fromhex(parts[2])
    except ValueError:
        return False
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)


def _public_user(user: dict[str, Any]) -> dict[str, str]:
    return {
        "id": str(user["id"]),
        "name": str(user["name"]),
        "email": str(user["email"]),
        "createdAt": str(user.get("createdAt", "")),
    }


def _prune_expired_sessions_unlocked(now: float) -> None:
    expired = [tok for tok, meta in _SESSIONS.items() if meta.get("expiresAt", 0) <= now]
    for tok in expired:
        _SESSIONS.pop(tok, None)


def _issue_session_unlocked(user_id: str) -> str:
    now = time.time()
    _prune_expired_sessions_unlocked(now)
    token = secrets.token_urlsafe(32)
    _SESSIONS[token] = {"userId": user_id, "expiresAt": now + SESSION_TTL_SECONDS}
    return token


def register_user(name: str, email: str, password: str) -> tuple[dict[str, str], str]:
    clean_name = name.strip()
    clean_email = email.strip().lower()
    if len(clean_name) < 2 or len(clean_name) > 60:
        raise ValueError("Display name must be between 2 and 60 characters.")
    if not clean_email or len(clean_email) > 120 or not EMAIL_RE.match(clean_email):
        raise ValueError("Please enter a valid email address.")
    if len(password) < 6 or len(password) > 128:
        raise ValueError("Password must be between 6 and 128 characters.")

    with _AUTH_LOCK:
        users = _load_users_unlocked()
        if any(str(u.get("email", "")).lower() == clean_email for u in users):
            raise FileExistsError("An account with this email already exists.")

        record = {
            "id": f"usr-{secrets.token_hex(6)}",
            "name": clean_name,
            "email": clean_email,
            "passwordHash": _hash_password(password),
            "createdAt": storage.utc_now_iso(),
        }
        users.append(record)
        _save_users_unlocked(users)
        token = _issue_session_unlocked(record["id"])
        return _public_user(record), token


def authenticate_user(email: str, password: str) -> tuple[dict[str, str], str] | None:
    clean_email = email.strip().lower()
    if not clean_email or not password:
        return None
    with _AUTH_LOCK:
        users = _load_users_unlocked()
        for user in users:
            if str(user.get("email", "")).lower() == clean_email:
                if _verify_password(password, str(user.get("passwordHash", ""))):
                    token = _issue_session_unlocked(str(user["id"]))
                    return _public_user(user), token
                return None
    return None


def get_auth_status(token: str | None) -> dict[str, Any]:
    with _AUTH_LOCK:
        users = _load_users_unlocked()
        has_users = len(users) > 0
        now = time.time()
        _prune_expired_sessions_unlocked(now)
        if token and token in _SESSIONS:
            session = _SESSIONS[token]
            user_id = session["userId"]
            for user in users:
                if str(user.get("id")) == user_id:
                    session["expiresAt"] = now + SESSION_TTL_SECONDS
                    return {
                        "authenticated": True,
                        "hasUsers": has_users,
                        "user": _public_user(user),
                    }
            _SESSIONS.pop(token, None)
        return {
            "authenticated": False,
            "hasUsers": has_users,
            "user": None,
        }


def revoke_session(token: str | None) -> bool:
    if not token:
        return False
    with _AUTH_LOCK:
        return _SESSIONS.pop(token, None) is not None


def clear_all_sessions_for_test() -> None:
    with _AUTH_LOCK:
        _SESSIONS.clear()
