"""Logging estructurado con redacción de datos sensibles.

Un solo formato (JSON, una línea por evento) para todos los entornos: es lo
que un agregador puede consultar y evita mantener dos rutas de código que se
desincronizan. Los campos siguen `10_OBSERVABILITY_PERFORMANCE.md`.

La lista de claves sensibles vive en `app.core.redaction`, compartida con la
auditoría.
"""

import json
import logging
import sys
import traceback
from datetime import UTC, datetime
from typing import Any

from app.core.redaction import redact
from app.core.request_context import get_request_id
from app.core.telemetry import current_trace_fields

# Campos que ya vienen en la envoltura del log; el resto del `context` se
# aplana en la raíz del evento.
_RESERVED_FIELDS = frozenset(
    {"timestamp", "level", "logger", "message", "event", "request_id", "trace_id", "span_id"}
)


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

        for key, value in getattr(record, "trace_fields", {}).items():
            payload[key] = value

        context = getattr(record, "context", None)
        if isinstance(context, dict):
            for key, value in redact(context).items():
                if key not in _RESERVED_FIELDS:
                    payload[key] = value

        if record.exc_info and record.exc_info[0] is not None:
            payload["exception"] = record.exc_info[0].__name__
            # Exception text, source lines and locals may contain request data.
            payload["traceback"] = [
                {"file": frame.filename, "line": frame.lineno, "function": frame.name}
                for frame in traceback.extract_tb(record.exc_info[2])
            ]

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
        record.trace_fields = current_trace_fields()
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
