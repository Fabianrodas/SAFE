"""Errores de aplicación y el sobre de error estable de la API.

El frontend decide por `code`, nunca por el mensaje humano. Los mensajes se
pueden reescribir sin romper clientes; los códigos, no.

Formato (`09_API_STANDARDS.md`):

    {"error": {"code": ..., "message": ..., "field_errors": {}, "request_id": ...}}
"""

import logging
from collections.abc import Mapping
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import exc as sqlalchemy_exc
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.request_context import get_request_id

logger = logging.getLogger("app.errors")

FieldErrors = dict[str, list[str]]


class AppError(Exception):
    """Error esperado del dominio o de la aplicación, con código estable."""

    status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR

    def __init__(self, code: str, message: str, *, field_errors: FieldErrors | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.field_errors: FieldErrors = field_errors or {}


class BadRequestError(AppError):
    status_code = status.HTTP_400_BAD_REQUEST


class UnauthenticatedError(AppError):
    status_code = status.HTTP_401_UNAUTHORIZED


class ForbiddenError(AppError):
    status_code = status.HTTP_403_FORBIDDEN


class NotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND


class ConflictError(AppError):
    status_code = status.HTTP_409_CONFLICT


class PayloadTooLargeError(AppError):
    status_code = status.HTTP_413_CONTENT_TOO_LARGE


class UnprocessableError(AppError):
    status_code = status.HTTP_422_UNPROCESSABLE_CONTENT


class RateLimitedError(AppError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS


class ServiceUnavailableError(AppError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE


# Código estable por status para errores que no nacen de un `AppError`
# (rutas inexistentes, `HTTPException` de terceros, validación de esquema).
STATUS_CODE_NAMES = {
    status.HTTP_400_BAD_REQUEST: "BAD_REQUEST",
    status.HTTP_401_UNAUTHORIZED: "UNAUTHENTICATED",
    status.HTTP_403_FORBIDDEN: "FORBIDDEN",
    status.HTTP_404_NOT_FOUND: "NOT_FOUND",
    status.HTTP_405_METHOD_NOT_ALLOWED: "METHOD_NOT_ALLOWED",
    status.HTTP_409_CONFLICT: "CONFLICT",
    status.HTTP_413_CONTENT_TOO_LARGE: "PAYLOAD_TOO_LARGE",
    status.HTTP_422_UNPROCESSABLE_CONTENT: "VALIDATION_ERROR",
    status.HTTP_429_TOO_MANY_REQUESTS: "RATE_LIMITED",
    status.HTTP_500_INTERNAL_SERVER_ERROR: "INTERNAL_ERROR",
    status.HTTP_503_SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
}

DEFAULT_MESSAGES = {
    status.HTTP_400_BAD_REQUEST: "La solicitud no es válida.",
    status.HTTP_401_UNAUTHORIZED: "Necesitas iniciar sesión.",
    status.HTTP_403_FORBIDDEN: "No tienes permiso para esta acción.",
    status.HTTP_404_NOT_FOUND: "No encontramos lo que buscas.",
    status.HTTP_405_METHOD_NOT_ALLOWED: "Método no permitido.",
    status.HTTP_409_CONFLICT: "La operación entra en conflicto con el estado actual.",
    status.HTTP_413_CONTENT_TOO_LARGE: "El contenido enviado es demasiado grande.",
    status.HTTP_422_UNPROCESSABLE_CONTENT: "Revisa los datos enviados.",
    status.HTTP_429_TOO_MANY_REQUESTS: "Demasiadas solicitudes. Intenta más tarde.",
    status.HTTP_500_INTERNAL_SERVER_ERROR: "Ocurrió un error inesperado.",
    status.HTTP_503_SERVICE_UNAVAILABLE: "El servicio no está disponible en este momento.",
}

GENERIC_MESSAGE = "Ocurrió un error inesperado."


def error_response(
    status_code: int,
    code: str,
    message: str,
    field_errors: FieldErrors | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {
                "code": code,
                "message": message,
                "field_errors": field_errors or {},
                "request_id": get_request_id(),
            }
        },
    )


def _looks_like_a_code(detail: Any) -> bool:
    """`HTTPException(detail="DATABASE_UNAVAILABLE")` conserva su código."""
    return isinstance(detail, str) and detail.isupper() and detail.replace("_", "").isalnum()


_MENSAJE_VALIDACION: dict[str, str] = {
    "missing": "Este campo es obligatorio.",
    "string_too_short": "Es demasiado corto.",
    "string_too_long": "Es demasiado largo.",
    "too_short": "Faltan elementos.",
    "too_long": "Tiene demasiados elementos.",
    "greater_than": "Debe ser mayor que {gt}.",
    "greater_than_equal": "Debe ser mayor o igual a {ge}.",
    "less_than": "Debe ser menor que {lt}.",
    "less_than_equal": "Debe ser menor o igual a {le}.",
    "int_parsing": "Debe ser un número entero.",
    "int_type": "Debe ser un número entero.",
    "float_parsing": "Debe ser un número.",
    "float_type": "Debe ser un número.",
    "decimal_parsing": "Debe ser un número.",
    "decimal_type": "Debe ser un número.",
    "decimal_max_places": "Tiene demasiados decimales.",
    "decimal_max_digits": "Tiene demasiados dígitos.",
    "bool_parsing": "Debe ser verdadero o falso.",
    "date_parsing": "No es una fecha válida.",
    "date_from_datetime_parsing": "No es una fecha válida.",
    "datetime_parsing": "No es una fecha y hora válida.",
    "uuid_parsing": "El identificador no es válido.",
    "string_pattern_mismatch": "El formato no es válido.",
    "literal_error": "Selecciona una opción válida.",
    "enum": "Selecciona una opción válida.",
    "extra_forbidden": "Este campo no está permitido.",
    "string_type": "Debe ser un texto.",
    "json_invalid": "La información enviada no es válida.",
}


def _mensaje_validacion(error: Mapping[str, Any]) -> str:
    """Mensaje en español para el usuario; nunca el texto técnico de Pydantic."""
    tipo = str(error.get("type", ""))
    if tipo == "value_error":
        # Los validadores propios ya escriben en español; Pydantic solo antepone "Value error, ".
        return str(error.get("msg", "")).removeprefix("Value error, ")
    plantilla = _MENSAJE_VALIDACION.get(tipo)
    if plantilla is None:
        return "El valor no es válido."
    try:
        return plantilla.format(**(error.get("ctx") or {}))
    except (KeyError, IndexError):
        return plantilla


def field_errors_from_validation(exc: RequestValidationError) -> FieldErrors:
    """Agrupa los errores de Pydantic por campo, sin el prefijo `body`/`query`."""
    grouped: FieldErrors = {}
    for error in exc.errors():
        parts = [str(part) for part in error["loc"] if part not in ("body", "query", "path")]
        field = ".".join(parts) if parts else "_"
        grouped.setdefault(field, []).append(_mensaje_validacion(error))
    return grouped


DATABASE_RETRY_AFTER_SECONDS = 5
_DB_DRIVER_MODULES = ("asyncpg.", "psycopg.")


def _raised_by_database_driver(exc: BaseException) -> bool:
    traceback = exc.__traceback__
    while traceback is not None:
        module = traceback.tb_frame.f_globals.get("__name__", "")
        if isinstance(module, str) and module.startswith(_DB_DRIVER_MODULES):
            return True
        traceback = traceback.tb_next
    return False


def is_database_unavailable(exc: BaseException) -> bool:
    """¿La excepción indica que PostgreSQL no está accesible (y reintentar sirve)?

    Se limita a conectividad: timeout del pool, conexión invalidada o un fallo de
    red/arranque que nace dentro del driver. Un `ConnectionRefusedError` de otro
    servicio (ClamAV, S3) no se clasifica aquí.
    """

    if isinstance(exc, sqlalchemy_exc.TimeoutError):
        return True
    if isinstance(exc, sqlalchemy_exc.DBAPIError):
        return bool(exc.connection_invalidated) or isinstance(exc, sqlalchemy_exc.InterfaceError)
    if isinstance(exc, OSError | TimeoutError) or type(exc).__module__.startswith("asyncpg"):
        return _raised_by_database_driver(exc)
    return False


def unexpected_error_response(exc: BaseException) -> JSONResponse:
    """Último recurso: se registra completo y se responde genérico.

    El cliente no debe ver clase de excepción, mensaje ni traza: son pistas de
    implementación y pueden contener datos de otros usuarios.

    Lo llama `RequestContextMiddleware`, no `add_exception_handler(Exception, ...)`:
    ese registro lo atiende `ServerErrorMiddleware`, que es la capa más externa
    de Starlette, y su respuesta no pasaría por el middleware que añade la
    cabecera `X-Request-ID`.
    """
    if is_database_unavailable(exc):
        # Caída de dependencia, no un bug: sin traza (puede incluir host/usuario).
        logger.warning(
            "base de datos no disponible",
            extra={
                "event": "database_unavailable",
                "context": {"exception": type(exc).__name__},
            },
        )
        response = error_response(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "DATABASE_UNAVAILABLE",
            "El servicio no está disponible en este momento. Intenta nuevamente en unos segundos.",
        )
        response.headers["Retry-After"] = str(DATABASE_RETRY_AFTER_SECONDS)
        return response
    logger.error(
        "excepción no controlada",
        extra={"event": "unhandled_exception"},
        exc_info=exc,
    )
    return error_response(
        status.HTTP_500_INTERNAL_SERVER_ERROR,
        STATUS_CODE_NAMES[status.HTTP_500_INTERNAL_SERVER_ERROR],
        GENERIC_MESSAGE,
    )


async def handle_app_error(request: Request, exc: Exception) -> JSONResponse:
    # La firma es `Exception` porque así la exige `add_exception_handler`; el
    # enrutado por tipo lo hace Starlette. `assert` no vale: desaparece con -O.
    if not isinstance(exc, AppError):
        return unexpected_error_response(exc)
    logger.info(
        "error de aplicación",
        extra={"event": "app_error", "context": {"code": exc.code, "status": exc.status_code}},
    )
    if exc.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR:
        request.scope.setdefault("state", {})["operational_error_code"] = exc.code
    return error_response(exc.status_code, exc.code, exc.message, exc.field_errors)


async def handle_http_exception(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, StarletteHTTPException):
        return unexpected_error_response(exc)
    default_message = DEFAULT_MESSAGES.get(exc.status_code, GENERIC_MESSAGE)
    if _looks_like_a_code(exc.detail):
        code, message = str(exc.detail), default_message
    else:
        code = STATUS_CODE_NAMES.get(exc.status_code, f"HTTP_{exc.status_code}")
        message = default_message
    if exc.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR:
        request.scope.setdefault("state", {})["operational_error_code"] = code
    return error_response(exc.status_code, code, message)


async def handle_validation_error(_: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):
        return unexpected_error_response(exc)
    return error_response(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        STATUS_CODE_NAMES[status.HTTP_422_UNPROCESSABLE_CONTENT],
        DEFAULT_MESSAGES[status.HTTP_422_UNPROCESSABLE_CONTENT],
        field_errors_from_validation(exc),
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, handle_app_error)
    app.add_exception_handler(StarletteHTTPException, handle_http_exception)
    app.add_exception_handler(RequestValidationError, handle_validation_error)
