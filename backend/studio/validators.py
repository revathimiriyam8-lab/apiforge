"""
Strict Pydantic v2 input validation models and JSON Schema validator for APIForge Django views.
"""
from __future__ import annotations

import json
import re
from typing import Any, Literal

import jsonschema
from pydantic import BaseModel, ConfigDict, Field, field_validator

HTTP_METHODS = Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
HEADER_NAME_RE = re.compile(r"^[!#$%&'*+\-.^_`|~0-9a-zA-Z]+$")


class KeyValueRowModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = ""
    key: str = ""
    value: str = ""
    enabled: bool = True
    description: str | None = ""


class AuthConfigModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    type: Literal["none", "basic", "bearer", "apikey", "custom"] = "none"
    username: str | None = None
    password: str | None = None
    token: str | None = None
    apiKeyName: str | None = None
    apiKeyValue: str | None = None
    apiKeyIn: Literal["header", "query"] | None = "header"
    customHeaderName: str | None = None
    customHeaderValue: str | None = None


class BodyConfigModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    mode: Literal["none", "json", "raw", "urlencoded", "multipart"] = "none"
    raw: str = ""
    formRows: list[KeyValueRowModel] = Field(default_factory=list)


class ExecuteRequestModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    requestId: str = Field(default="", max_length=120)
    method: HTTP_METHODS
    url: str = Field(min_length=1, max_length=4096)
    params: list[KeyValueRowModel] = Field(default_factory=list)
    headers: list[KeyValueRowModel] = Field(default_factory=list)
    auth: AuthConfigModel = Field(default_factory=AuthConfigModel)
    body: BodyConfigModel = Field(default_factory=BodyConfigModel)
    timeoutMs: int = Field(default=15000, ge=1000, le=120000)
    followRedirects: bool = True
    maxRedirects: int = Field(default=5, ge=0, le=15)
    verifyTls: bool = True
    collectionId: str | None = None
    savedRequestId: str | None = None
    requestName: str | None = ""
    rawUrlTemplate: str | None = None
    secretValues: list[str] = Field(default_factory=list)

    @field_validator("url")
    @classmethod
    def url_not_blank(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("URL cannot be blank")
        if any(c in stripped for c in ("\r", "\n", "\x00")):
            raise ValueError("URL contains illegal control characters")
        return stripped


class CollectionInputModel(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: str | None = None
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    baseUrl: str | None = None
    folders: list[dict[str, Any]] = Field(default_factory=list)
    requests: list[dict[str, Any]] = Field(default_factory=list)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Collection name is required")
        return s


class EnvironmentInputModel(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: str | None = None
    name: str = Field(min_length=1, max_length=120)
    kind: Literal["development", "testing", "production", "custom"] = "custom"
    baseUrl: str = ""
    variables: list[dict[str, Any]] = Field(default_factory=list)

    @field_validator("name")
    @classmethod
    def clean_env_name(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Environment name is required")
        return s


class MockRouteModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=160)
    method: HTTP_METHODS
    path: str = Field(min_length=1, max_length=512)
    statusCode: int = Field(default=200, ge=100, le=599)
    delayMs: int = Field(default=0, ge=0, le=3000)
    headers: list[KeyValueRowModel] = Field(default_factory=list)
    body: str = ""
    matchQueryKey: str | None = ""
    matchQueryValue: str | None = ""
    matchHeaderKey: str | None = ""
    matchHeaderValue: str | None = ""
    enabled: bool = True


class MockServerInputModel(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    running: bool = True
    routes: list[MockRouteModel] = Field(default_factory=list)


class SettingsPatchModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    theme: Literal["dark", "light"] | None = None
    defaultTimeoutMs: int | None = Field(default=None, ge=1000, le=120000)
    verifyTls: bool | None = None
    followRedirects: bool | None = None
    maxRedirects: int | None = Field(default=None, ge=0, le=15)
    maxHistoryEntries: int | None = Field(default=None, ge=10, le=1000)
    storeSensitiveInHistory: bool | None = None


def validate_header_name(name: str) -> bool:
    return bool(HEADER_NAME_RE.match(name.strip()))


def validate_json_and_schema(payload_text: str, schema_text: str | None = None) -> dict[str, Any]:
    """Validate raw JSON syntax and optionally validate against a JSON Schema document."""
    try:
        parsed = json.loads(payload_text)
    except json.JSONDecodeError as exc:
        return {
            "valid": False,
            "errorType": "json_syntax",
            "message": f"JSON syntax error at line {exc.lineno}, column {exc.colno}: {exc.msg}",
            "line": exc.lineno,
            "column": exc.colno,
        }

    if schema_text and schema_text.strip():
        try:
            schema_obj = json.loads(schema_text)
        except json.JSONDecodeError as exc:
            return {
                "valid": False,
                "errorType": "schema_syntax",
                "message": f"Schema JSON error at line {exc.lineno}, column {exc.colno}: {exc.msg}",
            }
        try:
            jsonschema.validate(instance=parsed, schema=schema_obj)
        except jsonschema.ValidationError as exc:
            path_str = ".".join(str(p) for p in exc.absolute_path) or "$"
            return {
                "valid": False,
                "errorType": "schema_mismatch",
                "message": f"Schema mismatch at {path_str}: {exc.message}",
            }
        except jsonschema.SchemaError as exc:
            return {
                "valid": False,
                "errorType": "invalid_schema",
                "message": f"Invalid JSON Schema definition: {exc.message}",
            }

    return {"valid": True, "formatted": json.dumps(parsed, indent=2)}
