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
