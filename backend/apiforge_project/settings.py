"""
Django settings for APIForge — API Development Studio.
Strictly database-free: zero ORM, zero SQLite, zero migrations, zero DB sessions.
"""
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or secrets.token_hex(32)
DEBUG = os.environ.get("DJANGO_DEBUG", "false").lower() == "true"

ALLOWED_HOSTS = ["127.0.0.1", "localhost", "testserver"]

# Strictly no database-backed Django apps (no admin, auth, contenttypes, sessions)
INSTALLED_APPS = [
    "studio",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "apiforge_project.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
            ],
        },
    },
]

WSGI_APPLICATION = "apiforge_project.wsgi.application"

# Explicitly no database configuration
DATABASES: dict = {}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = False
USE_TZ = True

DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024  # 5 MB
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Local JSON project storage directory
APIFORGE_PROJECTS_DIR = Path(
    os.environ.get("APIFORGE_PROJECTS_DIR", str(PROJECT_ROOT / "APIForgeProjects"))
).resolve()

# Isolated local Flask mock service address (loopback only)
MOCK_SERVICE_URL = os.environ.get("APIFORGE_MOCK_URL", "http://127.0.0.1:5055")
