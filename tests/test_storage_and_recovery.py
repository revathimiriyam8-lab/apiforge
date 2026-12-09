"""Automated tests for local JSON persistence, path confinement, backups, and corruption recovery."""
from __future__ import annotations

from pathlib import Path

import pytest

from studio import storage


def test_init_seeds_collections_environments_mocks_and_settings(isolated_projects_dir: Path) -> None:
    storage.init_storage()
    assert len(storage.list_collections()) >= 2
    assert len(storage.list_environments()) >= 3
    assert len(storage.list_mocks()) >= 1
    cfg = storage.get_settings()
    assert cfg["verifyTls"] is True
    assert cfg["projectDir"] == "APIForgeProjects"


def test_path_confinement_blocks_traversal(isolated_projects_dir: Path) -> None:
    assert storage.sanitize_id("../../etc/passwd") == "etc-passwd"
    with pytest.raises(ValueError):
        storage.sanitize_id("...///")
    with pytest.raises(ValueError):
        storage.safe_path(isolated_projects_dir / "collections", "../settings.json")


def test_corrupted_json_file_is_quarantined_and_recovers(isolated_projects_dir: Path) -> None:
    storage.init_storage()
    settings_fp = isolated_projects_dir / "settings.json"
    settings_fp.write_text("{broken json!!!", encoding="utf-8")

    recovered = storage.get_settings()
    assert recovered["verifyTls"] is True
    assert recovered["defaultTimeoutMs"] == 15000
    quarantined = list((isolated_projects_dir / "backups").glob("corrupt-settings-*.bak"))
    assert len(quarantined) == 1


def test_backup_and_restore_roundtrip(isolated_projects_dir: Path) -> None:
    storage.init_storage()
    storage.save_collection({"id": "custom-payments", "name": "Payments API", "description": "v1", "folders": [], "requests": []})
    backup = storage.create_backup()
    assert backup["collectionsCount"] >= 3

    assert storage.delete_collection("custom-payments") is True
    assert not any(c["id"] == "custom-payments" for c in storage.list_collections())

    restored = storage.restore_backup(backup["id"])
    assert restored["collections"] == backup["collectionsCount"]
    assert any(c["id"] == "custom-payments" for c in storage.list_collections())
