"""Middleware HTTP transversal: correlación y access log.

Se implementa como middleware ASGI puro en lugar de `BaseHTTPMiddleware` para
que el `ContextVar` del request id se vea desde los handlers de excepción, y
para que el access log se emita también cuando la respuesta es un error.
"""

import logging
import time
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from app.core.errors import unexpected_error_response
from app.core.request_context import normalize_incoming_request_id, request_id_context

logger = logging.getLogger("app.http")

Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]

REQUEST_ID_HEADER = b"x-request-id"


class RequestContextMiddleware:
    def __init__(self, app: Callable[[Scope, Receive, Send], Awaitable[None]]) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = _header(scope, REQUEST_ID_HEADER)
        request_id = normalize_incoming_request_id(incoming)
        token = request_id_context.set(request_id)
        started = time.perf_counter()
        status_code = 500
        response_started = False

        async def send_with_request_id(message: Message) -> None:
            nonlocal status_code, response_started
            if message["type"] == "http.response.start":
                status_code = int(message["status"])
                response_started = True
                headers = list(message.get("headers", []))
                headers.append((REQUEST_ID_HEADER, request_id.encode("ascii")))
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
        except Exception as exc:
            if response_started:
                # La respuesta ya empezó a viajar: no se puede reemplazar.
                raise
            response = unexpected_error_response(exc)
            await response(scope, receive, send_with_request_id)
        finally:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.info(
                "request completado",
                extra={
                    "event": "request_completed",
                    "context": {
                        "method": scope.get("method"),
                        "path": scope.get("path"),
                        "route": _route_template(scope),
                        "status": status_code,
                        "duration_ms": duration_ms,
                    },
                },
            )
            request_id_context.reset(token)


def _header(scope: Scope, name: bytes) -> str | None:
    headers: list[tuple[bytes, bytes]] = scope.get("headers", [])
    for key, value in headers:
        if key.lower() == name:
            return value.decode("latin-1")
    return None


def _route_template(scope: Scope) -> str:
    """Plantilla de ruta (`/api/v1/empresas/{empresa_id}`) para agrupar métricas.

    Agrupar por `path` haría explotar la cardinalidad con un id por empresa.
    No sirve `scope["route"].path_format`: FastAPI monta los routers incluidos,
    así que la ruta interna llega sin su prefijo (`/health` en vez de
    `/api/v1/health`) y `root_path` viene vacío. Se reconstruye sustituyendo, por
    segmento completo, cada valor de parámetro por su nombre.
    """
    path = str(scope.get("path", ""))
    params = scope.get("path_params") or {}
    if not params:
        return path
    names_by_value = {str(value): "{" + str(name) + "}" for name, value in params.items()}
    return "/".join(names_by_value.get(segment, segment) for segment in path.split("/"))
