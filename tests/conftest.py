"""Pytest configuration for APIForge Django + Flask test suite."""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
for p in (str(ROOT_DIR), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "apiforge_project.settings")

import django

django.setup()

from django.conf import settings as django_settings
from django.test import Client


@pytest.fixture()
def isolated_projects_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    projects_dir = tmp_path / "APIForgeProjects"
    monkeypatch.setattr(django_settings, "APIFORGE_PROJECTS_DIR", projects_dir)
    # Point to an unused port so Django's mock dispatcher uses the isolated in-process Flask app
    monkeypatch.setattr(django_settings, "MOCK_SERVICE_URL", "http://127.0.0.1:59999")
    return projects_dir


@pytest.fixture()
def django_client(isolated_projects_dir: Path) -> Client:
    return Client()
