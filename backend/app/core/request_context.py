"""Correlación por request.

El `request_id` vive en un `ContextVar` para que cualquier capa pueda anotarlo
en un log sin recibir el `Request` como parámetro. Un `ContextVar` es correcto
con asyncio: cada tarea ve su propio valor.
"""

import uuid
from contextvars import ContextVar

request_id_context: ContextVar[str | None] = ContextVar("safe_request_id", default=None)


def new_request_id() -> str:
    return str(uuid.uuid4())


def get_request_id() -> str | None:
    return request_id_context.get()


def normalize_incoming_request_id(value: str | None) -> str:
    """Acepta el `X-Request-ID` del cliente solo si es un UUID.

    El valor termina en logs y en respuestas de error, así que texto arbitrario
    del cliente permitiría inyectar líneas de log o inflar registros. Si no es
    un UUID se descarta en silencio y se genera uno nuevo.
    """
    if value is None:
        return new_request_id()
    try:
        return str(uuid.UUID(value.strip()))
    except (ValueError, AttributeError):
        return new_request_id()
