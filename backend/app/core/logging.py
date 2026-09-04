"""Logging estructurado con redacción de datos sensibles.

Un solo formato (JSON, una línea por evento) para todos los entornos: es lo
que un agregador puede consultar y evita mantener dos rutas de código que se
desincronizan. Los campos siguen `10_OBSERVABILITY_PERFORMANCE.md`.
"""

import json
import logging
import sys
from datetime import UTC, datetime
from typing import Any

from app.core.request_context import get_request_id

REDACTED = "***"

# Coincidencia por subcadena: cubre `password`, `contrasena_hash`, `access_token`,
# `set-cookie`, `numero_tarjeta`, etc. sin tener que enumerar cada variante.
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

# Campos que ya vienen en la envoltura del log; el resto del `context` se
# aplana en la raíz del evento.
_RESERVED_FIELDS = frozenset({"timestamp", "level", "logger", "message", "event", "request_id"})


def _is_sensitive(key: str) -> bool:
    lowered = key.lower()
    return any(part in lowered for part in SENSITIVE_KEY_PARTS)


def redact(value: Any, _depth: int = 0, _seen: frozenset[int] = frozenset()) -> Any:
    """Devuelve una copia con los valores sensibles reemplazados.

    Corta por profundidad y por identidad ya visitada: un log nunca debe colgar
    el proceso por una estructura cíclica.
    """
    if _depth > MAX_REDACTION_DEPTH or id(value) in _seen:
        return REDACTED if isinstance(value, dict | list) else value

    if isinstance(value, dict):
        seen = _seen | {id(value)}
        return {
            key: REDACTED if _is_sensitive(str(key)) else redact(item, _depth + 1, seen)
            for key, item in value.items()
        }
    if isinstance(value, list):
        seen = _seen | {id(value)}
        return [redact(item, _depth + 1, seen) for item in value]
    return value


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        event = getattr(record, "event", None)
        if event is not None:
            payload["event"] = event

        request_id = getattr(record, "request_id", None) or get_request_id()
        if request_id is not None:
            payload["request_id"] = request_id

        context = getattr(record, "context", None)
        if isinstance(context, dict):
            for key, value in redact(context).items():
                if key not in _RESERVED_FIELDS:
                    payload[key] = value

        if record.exc_info and record.exc_info[0] is not None:
            payload["exception"] = record.exc_info[0].__name__
            payload["traceback"] = self.formatException(record.exc_info)

        return json.dumps(payload, ensure_ascii=False, default=str)


HANDLER_NAME = "safe-json"
_FACTORY_MARK = "_safe_request_id_factory"


def install_record_factory() -> None:
    """Adjunta el `request_id` a cada `LogRecord` en el momento de crearlo.

    Leerlo al formatear sería frágil: el formateo puede ocurrir cuando el
    contexto del request ya se liberó (handler en cola, reproceso, captura de
    logs en tests) y entonces el evento perdería su correlación.
    """
    base = logging.getLogRecordFactory()
    if getattr(base, _FACTORY_MARK, False):
        return

    def factory(*args: Any, **kwargs: Any) -> logging.LogRecord:
        record = base(*args, **kwargs)
        record.request_id = get_request_id()
        return record

    setattr(factory, _FACTORY_MARK, True)
    logging.setLogRecordFactory(factory)


def configure_logging(level: str = "INFO") -> None:
    """Instala el handler JSON. Idempotente: los tests crean muchas apps.

    Solo reemplaza el handler propio: borrar todos los handlers del root
    desactivaría también los que instalan otras herramientas (por ejemplo la
    captura de logs de pytest), y entonces los logs no serían verificables.
    """
    install_record_factory()

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    handler.set_name(HANDLER_NAME)

    root = logging.getLogger()
    root.handlers = [h for h in root.handlers if h.get_name() != HANDLER_NAME] + [handler]
    root.setLevel(level.upper())

    # El access log lo emite nuestro middleware, con request_id y duración.
    logging.getLogger("uvicorn.access").handlers = []
    logging.getLogger("uvicorn.access").propagate = False
