"""Middleware HTTP transversal: correlación y access log.

Se implementa como middleware ASGI puro en lugar de `BaseHTTPMiddleware` para
que el `ContextVar` del request id se vea desde los handlers de excepción, y
para que el access log se emita también cuando la respuesta es un error.
"""

import logging
import time
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from app.core.errors import PayloadTooLargeError, unexpected_error_response
from app.core.request_context import normalize_incoming_request_id, request_id_context

logger = logging.getLogger("app.http")

Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]

REQUEST_ID_HEADER = b"x-request-id"


class RequestBodyLimitMiddleware:
    """Bounds streamed bodies for one route even when Content-Length is absent."""

    def __init__(
        self,
        app: Callable[[Scope, Receive, Send], Awaitable[None]],
        *,
        path: str,
        max_bytes: int,
    ) -> None:
        self.app = app
        self.path = path
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope.get("method") != "POST"
            or scope.get("path") != self.path
        ):
            await self.app(scope, receive, send)
            return

        received_bytes = 0

        async def limited_receive() -> Message:
            nonlocal received_bytes
            message = await receive()
            if message["type"] == "http.request":
                received_bytes += len(message.get("body", b""))
                if received_bytes > self.max_bytes:
                    raise PayloadTooLargeError(
                        "PROFESSIONAL_APPLICATION_REQUEST_TOO_LARGE",
                        "La postulaciÃ³n supera el tamaÃ±o mÃ¡ximo permitido.",
                    )
            return message

        await self.app(scope, limited_receive, send)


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


class SecurityHeadersMiddleware:
    """Cabeceras de seguridad en toda respuesta, también en las de error.

    La CSP estricta se aplica solo bajo el prefijo de la API: `/docs` carga
    Swagger UI desde un CDN y una CSP `default-src 'none'` lo dejaría en blanco.
    En producción `/docs` no existe.
    """

    def __init__(
        self,
        app: Callable[[Scope, Receive, Send], Awaitable[None]],
        *,
        api_prefix: str,
        hsts_enabled: bool,
        hsts_max_age_seconds: int,
    ) -> None:
        self.app = app
        self.api_prefix = api_prefix
        self.baseline: list[tuple[bytes, bytes]] = [
            (b"x-content-type-options", b"nosniff"),
            (b"x-frame-options", b"DENY"),
            (b"referrer-policy", b"no-referrer"),
            (b"cross-origin-opener-policy", b"same-origin"),
            (b"cross-origin-resource-policy", b"same-origin"),
        ]
        if hsts_enabled:
            self.baseline.append(
                (
                    b"strict-transport-security",
                    f"max-age={hsts_max_age_seconds}; includeSubDomains".encode("ascii"),
                )
            )
        self.api_csp = (
            b"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        is_api = str(scope.get("path", "")).startswith(self.api_prefix)

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {key.lower() for key, _ in headers}
                extra = list(self.baseline)
                if is_api:
                    extra.append((b"content-security-policy", self.api_csp))
                headers.extend((key, value) for key, value in extra if key not in present)
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)
