"""Redacción de valores sensibles.

Vive en su propio módulo porque la usan dos consumidores con el mismo riesgo:
los logs estructurados y la tabla de auditoría. Una sola lista de claves evita
que una de las dos se quede atrás.
"""

import re
from typing import Any
from urllib.parse import urlsplit, urlunsplit

REDACTED = "***"

# Coincidencia por subcadena: cubre `password`, `contrasena_hash`, `access_token`,
# `set-cookie`, `numero_tarjeta`, etc. sin enumerar cada variante.
SENSITIVE_KEY_PARTS = (
    "password",
    "passwd",
    "contrasena",
    "token",
    "secret",
    "authorization",
    "cookie",
    "cvv",
    "tarjeta",
    "api_key",
    "apikey",
    "private_key",
)

MAX_REDACTION_DEPTH = 8
_SECRET_ASSIGNMENT = re.compile(
    r"(?i)(\b(?:password|passwd|contrase(?:n|\u00f1)a|access[_-]?token|refresh[_-]?token|"
    r"token|secret|authorization|api[_-]?key|client[_-]?secret)\b\s*[:=]\s*)"
    r"(?:(?:Bearer)\s+)?([^\s,;&]+)"
)
_BEARER_CREDENTIAL = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/-]+=*")
_JWT_CREDENTIAL = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_URL = re.compile(r"\b[a-z][a-z0-9+.-]*://[^\s<>\"']+", re.IGNORECASE)


def redact_text(value: str) -> str:
    """Hide common inline credentials, URL userinfo and URL query/fragment values.

    Incidents can contain legacy free-form diagnostics rather than structured
    keys, so the dictionary redactor alone cannot protect their descriptions.
    These substitutions are intentionally conservative and only affect values
    presented in operational history; functional URLs in domain responses are
    not routed through this helper.
    """
    redacted = _SECRET_ASSIGNMENT.sub(r"\1***", value)
    redacted = _BEARER_CREDENTIAL.sub("Bearer ***", redacted)
    redacted = _JWT_CREDENTIAL.sub("***", redacted)

    def hide_url_parts(match: re.Match[str]) -> str:
        candidate = match.group(0)
        try:
            parts = urlsplit(candidate)
        except ValueError:
            return "***"
        netloc = parts.netloc
        if "@" in netloc:
            netloc = f"***@{netloc.rpartition('@')[2]}"
        return urlunsplit(
            parts._replace(
                netloc=netloc,
                query="***" if parts.query else "",
                fragment="***" if parts.fragment else "",
            )
        )

    return _URL.sub(hide_url_parts, redacted)


def is_sensitive(key: str) -> bool:
    lowered = key.lower()
    return any(part in lowered for part in SENSITIVE_KEY_PARTS)


def redact(value: Any, _depth: int = 0, _seen: frozenset[int] = frozenset()) -> Any:
    """Devuelve una copia con los valores sensibles reemplazados.

    Corta por profundidad y por identidad ya visitada: ni un log ni una
    auditoría deben poder colgar el proceso por una estructura cíclica.
    """
    if _depth > MAX_REDACTION_DEPTH or id(value) in _seen:
        return REDACTED if isinstance(value, dict | list) else value

    if isinstance(value, dict):
        seen = _seen | {id(value)}
        return {
            key: REDACTED if is_sensitive(str(key)) else redact(item, _depth + 1, seen)
            for key, item in value.items()
        }
    if isinstance(value, list):
        seen = _seen | {id(value)}
        return [redact(item, _depth + 1, seen) for item in value]
    return value
