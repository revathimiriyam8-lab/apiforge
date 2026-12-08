"""
Server-side cURL parser/generator and OpenAPI 3.0 YAML/JSON import/export using PyYAML.
"""
from __future__ import annotations

import json
import re
import shlex
import time
from typing import Any
from urllib.parse import parse_qsl, urlparse, urlunparse

import yaml

from .storage import utc_now_iso

VALID_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}


def parse_curl_command(curl_text: str) -> dict[str, Any]:
    normalized = re.sub(r"\\\r?\n", " ", curl_text or "").strip()
    if not normalized:
        raise ValueError("Paste a cURL command to import.")

    try:
        tokens = shlex.split(normalized)
    except ValueError as exc:
        raise ValueError(f"Could not tokenize cURL command: {exc}") from exc

    if not tokens:
        raise ValueError("Empty cURL command.")

    idx = 1 if tokens[0].lower() == "curl" else 0
    method: str | None = None
    raw_url = ""
    headers: list[dict[str, Any]] = []
    params: list[dict[str, Any]] = []
    auth: dict[str, Any] = {"type": "none"}
    data_chunks: list[str] = []
    form_rows: list[dict[str, Any]] = []
    is_urlencoded = False
    is_multipart = False

    while idx < len(tokens):
        tok = tokens[idx]
        if tok in ("-X", "--request") and idx + 1 < len(tokens):
            idx += 1
            m = tokens[idx].upper()
            method = m if m in VALID_METHODS else "GET"
        elif tok in ("-H", "--header") and idx + 1 < len(tokens):
            idx += 1
            hdr = tokens[idx]
            if ":" in hdr:
                k, v = hdr.split(":", 1)
                k, v = k.strip(), v.strip()
                if k.lower() == "authorization" and v.startswith("Bearer "):
                    auth = {"type": "bearer", "token": v[7:].strip()}
                else:
                    headers.append({"id": f"h-{len(headers)}", "key": k, "value": v, "enabled": True})
        elif tok in ("-u", "--user") and idx + 1 < len(tokens):
            idx += 1
            creds = tokens[idx]
            user, _, pwd = creds.partition(":")
            auth = {"type": "basic", "username": user, "password": pwd}
        elif tok in ("-d", "--data", "--data-raw", "--data-binary") and idx + 1 < len(tokens):
            idx += 1
            data_chunks.append(tokens[idx])
        elif tok == "--data-urlencode" and idx + 1 < len(tokens):
            idx += 1
            is_urlencoded = True
            k, _, v = tokens[idx].partition("=")
            form_rows.append({"id": f"f-{len(form_rows)}", "key": k, "value": v, "enabled": True})
        elif tok in ("-F", "--form") and idx + 1 < len(tokens):
            idx += 1
            is_multipart = True
            k, _, v = tokens[idx].partition("=")
            form_rows.append({"id": f"f-{len(form_rows)}", "key": k, "value": v, "enabled": True})
        elif tok in ("-I", "--head"):
            method = "HEAD"
        elif tok == "--url" and idx + 1 < len(tokens):
            idx += 1
            raw_url = tokens[idx]
        elif not tok.startswith("-") and not raw_url:
            raw_url = tok
        idx += 1

    if not raw_url:
        raise ValueError("Could not find a target URL in the cURL command.")

    is_mock = raw_url.startswith("/mock-server/")
    parsed = urlparse(f"http://mock.apiforge.local{raw_url}" if is_mock else raw_url)
    for k, v in parse_qsl(parsed.query, keep_blank_values=True):
        params.append({"id": f"p-{len(params)}", "key": k, "value": v, "enabled": True})

    clean_url = parsed.path if is_mock else urlunparse(parsed._replace(query=""))
    combined_data = "&".join(data_chunks)

    if not method:
        method = "POST" if (combined_data or form_rows) else "GET"

    body: dict[str, Any] = {"mode": "none", "raw": "", "formRows": []}
    if is_multipart:
        body = {"mode": "multipart", "raw": "", "formRows": form_rows}
    elif is_urlencoded:
        body = {"mode": "urlencoded", "raw": "", "formRows": form_rows}
    elif combined_data:
        try:
            parsed_json = json.loads(combined_data)
            body = {"mode": "json", "raw": json.dumps(parsed_json, indent=2), "formRows": []}
        except json.JSONDecodeError:
            body = {"mode": "raw", "raw": combined_data, "formRows": []}

    leaf = [seg for seg in parsed.path.split("/") if seg][-1:] or ["Request"]
    return {
        "name": f"Imported {method} {leaf[0]}",
        "method": method,
        "url": clean_url,
        "params": params,
        "headers": headers,
        "auth": auth,
        "body": body,
    }


def import_openapi_spec(raw_content: str) -> dict[str, Any]:
    if not raw_content or not raw_content.strip():
        raise ValueError("OpenAPI specification content is empty.")

    try:
        spec = json.loads(raw_content)
    except json.JSONDecodeError:
        try:
            spec = yaml.safe_load(raw_content)
        except yaml.YAMLError as exc:
            raise ValueError(f"Could not parse OpenAPI as JSON or YAML: {exc}") from exc

    if not isinstance(spec, dict) or (not spec.get("openapi") and not spec.get("swagger")):
        raise ValueError('OpenAPI document must include an "openapi" or "swagger" version field.')

    info = spec.get("info") if isinstance(spec.get("info"), dict) else {}
    title = str(info.get("title") or "Imported OpenAPI Collection").strip()
    description = str(info.get("description") or "Imported from OpenAPI specification.")
    servers = spec.get("servers") if isinstance(spec.get("servers"), list) else []
    base_url = str(servers[0].get("url")) if servers and isinstance(servers[0], dict) and servers[0].get("url") else "{{base_url}}"

    paths = spec.get("paths") if isinstance(spec.get("paths"), dict) else {}
    folders: dict[str, dict[str, str]] = {}
    requests_list: list[dict[str, Any]] = []
    now = utc_now_iso()

    for route_path, path_item in paths.items():
        if not isinstance(path_item, dict):
            continue
        for method_key, op in path_item.items():
            method_upper = method_key.upper()
            if method_upper not in VALID_METHODS or not isinstance(op, dict):
                continue

            tags = op.get("tags") if isinstance(op.get("tags"), list) else []
            tag_name = str(tags[0]) if tags else "General"
            folder_id = "folder-" + re.sub(r"[^a-z0-9]+", "-", tag_name.lower()).strip("-")
            folders.setdefault(folder_id, {"id": folder_id, "name": tag_name})

            params: list[dict[str, Any]] = []
            headers: list[dict[str, Any]] = [{"id": f"h-acc-{len(requests_list)}", "key": "Accept", "value": "application/json", "enabled": True}]
            for p in op.get("parameters") or []:
                if not isinstance(p, dict) or not p.get("name"):
                    continue
                p_name = str(p["name"])
                example_val = str(p.get("example", ""))
                row = {
                    "id": f"p-{len(params)}-{len(requests_list)}",
                    "key": p_name,
                    "value": example_val,
                    "enabled": bool(p.get("required", False)),
                    "description": str(p.get("description") or ""),
                }
                if p.get("in") == "query":
                    params.append(row)
                elif p.get("in") == "header":
                    headers.append(row)

            body = {"mode": "none", "raw": "", "formRows": []}
            req_body = op.get("requestBody") if isinstance(op.get("requestBody"), dict) else None
            content = req_body.get("content") if req_body and isinstance(req_body.get("content"), dict) else {}
            json_content = content.get("application/json") if isinstance(content.get("application/json"), dict) else None
            if json_content:
                headers.append({"id": f"h-ct-{len(requests_list)}", "key": "Content-Type", "value": "application/json", "enabled": True})
                if "example" in json_content:
                    body = {"mode": "json", "raw": json.dumps(json_content["example"], indent=2), "formRows": []}
                elif isinstance(json_content.get("schema"), dict) and isinstance(json_content["schema"].get("properties"), dict):
                    sample = {}
                    for k, prop in json_content["schema"]["properties"].items():
                        if not isinstance(prop, dict):
                            continue
                        if "example" in prop:
                            sample[k] = prop["example"]
                        elif prop.get("type") in ("integer", "number"):
                            sample[k] = 0
                        elif prop.get("type") == "boolean":
                            sample[k] = True
                        elif prop.get("type") == "array":
                            sample[k] = []
                        else:
                            sample[k] = ""
                    body = {"mode": "json", "raw": json.dumps(sample, indent=2), "formRows": []}

            norm_path = re.sub(r"\{([^}]+)\}", r"{{\1}}", str(route_path))
            full_url = f"{base_url.rstrip('/')}/{norm_path.lstrip('/')}"
            name = str(op.get("summary") or op.get("operationId") or f"{method_upper} {route_path}").strip()

            requests_list.append(
                {
                    "id": f"req-{int(time.time() * 1000)}-{len(requests_list)}",
                    "name": name,
                    "description": str(op.get("description") or ""),
                    "folderId": folder_id,
                    "method": method_upper,
                    "url": full_url,
                    "params": params,
                    "headers": headers,
                    "auth": {"type": "none"},
                    "body": body,
                    "assertions": [{"id": f"a-{len(requests_list)}", "enabled": True, "type": "status_range", "target": "status", "expected": "2xx"}],
                    "testScript": "expect status in 2xx",
                    "updatedAt": now,
                }
            )

    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:44] or "openapi"
    return {
        "id": f"{slug}-{int(time.time())}",
        "name": title,
        "description": description,
        "baseUrl": base_url,
        "folders": list(folders.values()),
        "requests": requests_list,
        "createdAt": now,
        "updatedAt": now,
    }


def export_collection_openapi(collection: dict[str, Any], fmt: str = "yaml") -> str:
    paths: dict[str, dict[str, Any]] = {}
    folder_names = {f.get("id"): f.get("name", "General") for f in collection.get("folders") or []}

    for req in collection.get("requests") or []:
        url_str = str(req.get("url") or "/")
        stripped = re.sub(r"\{\{[^}]+\}\}", "placeholder", url_str)
        parsed = urlparse(stripped)
        route_path = parsed.path or "/"
        if not route_path.startswith("/"):
            route_path = f"/{route_path}"

        paths.setdefault(route_path, {})
        method = str(req.get("method") or "GET").lower()
        op: dict[str, Any] = {
            "summary": req.get("name") or f"{method.upper()} {route_path}",
            "description": req.get("description") or "",
            "tags": [folder_names.get(req.get("folderId"), "General")],
            "responses": {"200": {"description": "Successful response"}},
        }
        paths[route_path][method] = op

    doc = {
        "openapi": "3.0.3",
        "info": {
            "title": collection.get("name") or "APIForge Collection",
            "version": "1.0.0",
            "description": collection.get("description") or "Generated by APIForge Studio",
        },
        "servers": [{"url": collection.get("baseUrl") or "https://api.example.com"}],
        "paths": paths,
    }
    if fmt == "json":
        return json.dumps(doc, indent=2)
    return yaml.safe_dump(doc, sort_keys=False)
