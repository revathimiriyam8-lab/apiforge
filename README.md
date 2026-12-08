# APIForge — API Development Studio

A local-first API development, HTTP request testing, JSON inspection, isolated mock server, automated assertion, and OpenAPI documentation studio built with **Python Django**, an isolated **Flask** mock service, **HTTPX**, **Pydantic**, **PyYAML**, **jsonschema**, and a **React + TypeScript** developer workspace.

## Architecture (Strictly Database-Free)

- **Python Django Backend (`backend/`)**: Database-free Django 5 application (`DATABASES = {}`, no ORM, no SQLite, no migrations) providing REST endpoints (`/api/*`), Pydantic input validation, `jsonschema` validation, `httpx` HTTP/HTTPS execution engine, OpenAPI 3.0 YAML/JSON import, cURL parsing, and atomic JSON file persistence in `APIForgeProjects/`.
- **Flask Isolated Mock Service (`mock_service/`)**: Dedicated loopback-only Flask service (`127.0.0.1:5055`) serving `/mock-server/<server_id>/*` with dynamic `:param` paths, query/header matching, bounded latency simulation, start/stop isolation, and redacted request history logs.
- **Studio Gateway & Frontend (`server.ts` + `src/`)**: Serves the developer workbench on port `3000`, spawns and manages the local Django (`127.0.0.1:8000`) and Flask (`127.0.0.1:5055`) services, proxies `/api/*` and `/mock-server/*`, and persists open Workbench tabs in browser `localStorage` (with auth secrets stripped).

## Local JSON Storage Layout

```text
APIForgeProjects/
├── collections/      # Saved collections and folders (*.json)
├── environments/     # Development, Testing, Production variables (*.json)
├── history/          # Sanitized request history (history.json)
├── documentation/    # Custom Markdown documentation notes (*.json)
├── mocks/            # Mock server configs and captured mock request logs
├── backups/          # One-click JSON workspace snapshots & corrupt-file quarantines
└── settings.json     # Theme, timeout, TLS, and history preferences
```

## Security Safeguards

- Outbound HTTP requests validate `http:` / `https:` schemes, enforce TLS certificate verification by default, and block loopback, private RFC1918, CGNAT, and cloud metadata IP ranges (re-validated across every redirect).
- Local mock routes run through the isolated Flask service bound strictly to `127.0.0.1`, clearly distinguished from external HTTP calls.
- All file operations confine reads and writes inside `APIForgeProjects/` using sanitized identifiers and atomic file replacement.
- Secrets and sensitive headers are omitted from logs, request history, browser tab persistence, and default exports.

## Installation & Running Locally

```bash
# 1. Install frontend & gateway dependencies
npm install

# 2. Set up Python virtual environment & install Django/Flask dependencies
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 3. Start APIForge Studio (launches Django, Flask Mock Service, and Studio UI on port 3000)
npm run dev
```

## Running Automated Tests

```bash
# Python Django + Flask + HTTPX + Storage + Security suite (pytest)
.venv/bin/pytest -v

# TypeScript / Frontend & Gateway unit tests
npx tsx --test server/apiforge.test.ts
```
