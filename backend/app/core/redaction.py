"""Redacción de valores sensibles.

Vive en su propio módulo porque la usan dos consumidores con el mismo riesgo:
los logs estructurados y la tabla de auditoría. Una sola lista de claves evita
que una de las dos se quede atrás.
"""

from typing import Any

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
