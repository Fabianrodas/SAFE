"""Middleware HTTP transversal: correlación y access log.

Se implementa como middleware ASGI puro en lugar de `BaseHTTPMiddleware` para
que el `ContextVar` del request id se vea desde los handlers de excepción, y
para que el access log se emita también cuando la respuesta es un error.
"""

import logging
import re
import time
from collections.abc import Awaitable, Callable, MutableMapping
from contextlib import nullcontext
from typing import Any
from uuid import uuid4

from sqlalchemy import text

from app.core.errors import (
    PayloadTooLargeError,
    is_database_unavailable,
    unexpected_error_response,
)
from app.core.request_context import normalize_incoming_request_id, request_id_context
from app.core.telemetry import Telemetry, normalized_method
from app.modules.notifications.events import AdminEvent, notify_admins

logger = logging.getLogger("app.http")

Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]

REQUEST_ID_HEADER = b"x-request-id"


async def _record_operational_incident(
    scope: Scope,
    *,
    request_id: str,
    method: str,
    route: str,
    status_code: int,
) -> None:
    """Persist a redacted, correlated incident for an API server failure.

    Expected 4xx responses never reach this function. Database outages are
    omitted because the incident store is the same unavailable dependency.
    Open incidents with the same code and module are coalesced to limit noise.
    """
    state = scope.get("state", {})
    error_code = state.get("operational_error_code")
    if not isinstance(error_code, str) or not error_code:
        error_code = f"HTTP_{status_code}"
    normalized_code = re.sub(r"[^A-Za-z0-9_.-]+", "_", error_code)[:80]
    if not normalized_code or "DATABASE" in normalized_code.upper():
        return

    app = scope.get("app")
    session_factory = getattr(getattr(app, "state", None), "session_factory", None)
    if session_factory is None:
        return

    path_template = route
    if path_template.startswith("/api/v1/"):
        path_template = path_template[len("/api/v1/") :]
    module = re.sub(r"[^A-Za-z0-9_.-]+", "_", path_template.split("/", 1)[0])[:80]
    module = module or "api"
    description = (f"Respuesta HTTP {status_code} en {method} {route}. Solicitud {request_id}.")[
        :4000
    ]

    try:
        async with session_factory() as session:
            await session.execute(
                text("SELECT pg_advisory_xact_lock(hashtext(:key)::bigint)"),
                {"key": f"safe-operational-incident:{normalized_code}:{module}"},
            )
            existing_id = await session.scalar(
                text(
                    "SELECT incidencia_id FROM public.incidencia "
                    "WHERE codigo_error=:error_code AND modulo=:module "
                    "AND estado IN ('ABIERTA','REVISADA') "
                    "ORDER BY created_at DESC LIMIT 1 FOR UPDATE"
                ),
                {"error_code": normalized_code, "module": module},
            )
            if existing_id is not None:
                await session.execute(
                    text(
                        "UPDATE public.incidencia SET updated_at=clock_timestamp() "
                        "WHERE incidencia_id=:id"
                    ),
                    {"id": existing_id},
                )
            else:
                log_id = await session.scalar(
                    text(
                        "INSERT INTO public.log_sistema (accion,modulo) "
                        "VALUES ('OPERATIONAL_HTTP_ERROR',:module) RETURNING log_id"
                    ),
                    {"module": module},
                )
                code = f"SAFEOPS{uuid4().hex[:12].upper()}"
                title = f"Error HTTP {status_code} en {module}"[:180]
                incident_id = await session.scalar(
                    text(
                        "INSERT INTO public.incidencia "
                        "(log_id,codigo,codigo_error,titulo,descripcion,modulo,estado) "
                        "VALUES (:log_id,:code,:error_code,:title,:description,:module,'ABIERTA') "
                        "RETURNING incidencia_id"
                    ),
                    {
                        "log_id": log_id,
                        "code": code,
                        "error_code": normalized_code,
                        "title": title,
                        "description": description,
                        "module": module,
                    },
                )
                # Solo una incidencia nueva avisa; las repeticiones actualizan la abierta.
                await notify_admins(
                    session,
                    event=AdminEvent.NEW_INCIDENT,
                    subject_id=incident_id,
                    title="Nueva incidencia operativa",
                    message=f"{title} ({code}). Revisa el detalle y su estado.",
                    destination=f"/app/admin/incidencias-auditoria?incidencia={code}",
                    priority="ALTA",
                )
            await session.commit()
    except Exception as exc:
        # Incident recording must not replace the original error response.
        logger.warning(
            "No se pudo persistir la incidencia operativa",
            extra={
                "event": "operational_incident_persistence_failed",
                "context": {"exception": type(exc).__name__, "status": status_code},
            },
        )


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
    def __init__(
        self,
        app: Callable[[Scope, Receive, Send], Awaitable[None]],
        *,
        telemetry: Telemetry,
        api_prefix: str,
    ) -> None:
        self.app = app
        self.telemetry = telemetry
        self.api_prefix = api_prefix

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

        method = normalized_method(str(scope.get("method", "")))
        # Scraping does not create its own metric series or traces.
        is_scrape = scope.get("path") == "/metrics"
        span_context = (
            nullcontext(None)
            if is_scrape
            else self.telemetry.request_span(method, _header(scope, b"traceparent"))
        )
        try:
            with span_context as span:
                try:
                    await self.app(scope, receive, send_with_request_id)
                except Exception as exc:
                    if response_started:
                        status_code = 500
                        raise
                    if not getattr(exc, "code", None):
                        scope.setdefault("state", {})["operational_error_code"] = (
                            "DATABASE_UNAVAILABLE"
                            if is_database_unavailable(exc)
                            else "INTERNAL_ERROR"
                        )
                    response = unexpected_error_response(exc)
                    await response(scope, receive, send_with_request_id)
                finally:
                    duration = time.perf_counter() - started
                    route = _route_template(scope, self.api_prefix)
                    if status_code >= 500 and str(scope.get("path", "")).startswith(
                        self.api_prefix + "/"
                    ):
                        await _record_operational_incident(
                            scope,
                            request_id=request_id,
                            method=method,
                            route=route,
                            status_code=status_code,
                        )
                    if not is_scrape:
                        self.telemetry.complete(
                            method, route, status_code, duration, request_id, span
                        )
                    logger.info(
                        "request completado",
                        extra={
                            "event": "request_completed",
                            "context": {
                                "method": method,
                                "path": route,
                                "route": route,
                                "status": status_code,
                                "duration_ms": round(duration * 1000, 2),
                            },
                        },
                    )
        finally:
            request_id_context.reset(token)


def _header(scope: Scope, name: bytes) -> str | None:
    headers: list[tuple[bytes, bytes]] = scope.get("headers", [])
    for key, value in headers:
        if key.lower() == name:
            return value.decode("latin-1")
    return None


def _route_template(scope: Scope, api_prefix: str) -> str:
    """Use only registered templates, including catch-all parameters.

    FastAPI's included router exposes an internal template without its include
    prefix. This application uses one configured API prefix. No value from an
    actual request path or parameter is ever copied into the returned label.
    """
    route = scope.get("route")
    template = getattr(route, "path_format", None)
    if not isinstance(template, str):
        return "unmatched"
    if str(scope.get("path", "")).startswith(api_prefix + "/") and not template.startswith(
        api_prefix + "/"
    ):
        return api_prefix + template
    return template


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
