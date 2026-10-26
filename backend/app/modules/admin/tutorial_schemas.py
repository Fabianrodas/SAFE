"""Strict request and response contracts for the Admin tutorial catalog."""

from __future__ import annotations

import ipaddress
import re
from typing import Any, Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

TutorialAudience = Literal["EMPRESA", "COLABORADOR", "TODOS"]
TutorialState = Literal["BORRADOR", "PUBLICADO", "OCULTO"]
_LOCAL_SUFFIXES = (".localhost", ".local", ".internal", ".lan", ".home", ".intranet")


def validate_public_https_url(value: str) -> str:
    """Accept HTTPS URLs without credentials or literal/private/local hosts.

    The API never fetches a submitted URL. The checks also keep browser playback
    from being pointed at obvious loopback/private destinations.
    """
    normalized = value.strip()
    try:
        parsed = urlsplit(normalized)
        host = parsed.hostname
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Usa un enlace HTTPS válido.") from exc

    if (
        parsed.scheme.lower() != "https"
        or not host
        or parsed.username is not None
        or parsed.password is not None
        or any(character.isspace() or ord(character) < 32 for character in normalized)
    ):
        raise ValueError("Usa un enlace HTTPS válido sin usuario ni contraseña.")
    if port is not None and not 1 <= port <= 65535:
        raise ValueError("El puerto del enlace no es válido.")

    hostname = host.rstrip(".").lower()
    if "%" in hostname or "\\" in hostname:
        raise ValueError("El dominio del enlace no es válido.")
    ascii_hostname = hostname
    try:
        address = ipaddress.ip_address(hostname)
    except ValueError:
        try:
            ascii_hostname = hostname.encode("idna").decode("ascii")
        except UnicodeError as exc:
            raise ValueError("El dominio del enlace no es válido.") from exc

        try:
            address = ipaddress.ip_address(ascii_hostname)
        except ValueError:
            address = None

    if address is not None:
        if not address.is_global:
            raise ValueError("El enlace no puede apuntar a una dirección IP privada.")
    else:
        if re.fullmatch(
            r"(?i)(?:0x[0-9a-f]+|[0-9]+)(?:\.(?:0x[0-9a-f]+|[0-9]+))*",
            ascii_hostname,
        ):
            raise ValueError("El enlace no puede apuntar a una dirección IP privada.") from None

        labels = ascii_hostname.split(".")
        if (
            "." not in ascii_hostname
            or ascii_hostname == "localhost"
            or ascii_hostname.endswith(_LOCAL_SUFFIXES)
            or len(ascii_hostname) > 253
            or any(
                not label
                or len(label) > 63
                or label.startswith("-")
                or label.endswith("-")
                or re.fullmatch(r"[a-z0-9-]+", label) is None
                for label in labels
            )
        ):
            raise ValueError("El enlace debe usar un dominio público.") from None

    return normalized


class _TutorialWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    modulo: str = Field(min_length=1, max_length=60, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    titulo: str = Field(min_length=1, max_length=180)
    descripcion: str | None = Field(default=None, max_length=10_000)
    categoria: str = Field(min_length=1, max_length=80)
    audiencia: TutorialAudience
    url_video: str = Field(min_length=1, max_length=2048)
    url_miniatura: str | None = Field(default=None, max_length=2048)
    duracion_segundos: int | None = Field(default=None, ge=0, le=2_147_483_647)
    estado: TutorialState = "BORRADOR"
    orden_visualizacion: int = Field(default=0, ge=0, le=2_147_483_647)

    @field_validator("url_video")
    @classmethod
    def video_uses_public_https(cls, value: str) -> str:
        return validate_public_https_url(value)

    @field_validator("url_miniatura", mode="before")
    @classmethod
    def blank_thumbnail_is_optional(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("url_miniatura")
    @classmethod
    def thumbnail_uses_public_https(cls, value: str | None) -> str | None:
        return validate_public_https_url(value) if value else value


class AdminTutorialWrite(_TutorialWrite):
    """Only client-owned tutorial fields; publication dates and actors are server-owned."""


class AdminTutorialResponse(BaseModel):
    id: UUID
    modulo: str | None
    modulo_nombre: str | None
    titulo: str
    descripcion: str
    categoria: str
    audiencia: TutorialAudience
    url_video: str
    url_miniatura: str | None
    duracion_segundos: int | None
    estado: TutorialState
    orden_visualizacion: int
    created_at: str
    updated_at: str
    published_at: str | None
    created_by: UUID | None
    updated_by: UUID | None


class AdminTutorialModuleResponse(BaseModel):
    codigo: str
    nombre: str
    descripcion: str | None
    activo: bool


class AdminTutorialAuditResponse(BaseModel):
    id: UUID
    usuario_id: UUID | None
    registro_id: str
    accion: Literal["INSERT", "UPDATE", "DELETE"]
    valores_anteriores: Any | None
    valores_nuevos: Any | None
    created_at: str


class AdminTutorialCatalogResponse(BaseModel):
    modules: list[AdminTutorialModuleResponse]
    tutorials: list[AdminTutorialResponse]
    audits: list[AdminTutorialAuditResponse]
