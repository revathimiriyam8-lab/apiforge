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
