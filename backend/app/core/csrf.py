"""CSRF por doble envío de cookie.

El navegador manda la cookie de sesión sola en cualquier petición que provoque
un sitio ajeno. Lo que ese sitio no puede hacer es leer la cookie CSRF ni
ponerla en una cabecera, porque para eso necesitaría ejecutar JavaScript en
nuestro origen. Comparar cookie y cabecera es lo que distingue una mutación
hecha por el frontend de una provocada desde fuera.

La comprobación se aplica solo si la petición trae cookie de sesión: sin
autenticación implícita no hay nada que un tercero pueda aprovechar.
"""

import secrets

from fastapi import Request, Response

from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError

CSRF_HEADER = "X-CSRF-Token"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})
TOKEN_BYTES = 32


def new_csrf_token() -> str:
    return secrets.token_urlsafe(TOKEN_BYTES)


def issue_csrf_cookie(response: Response, settings: Settings) -> str:
    """Emite la cookie CSRF. No es HttpOnly: el frontend tiene que poder leerla."""
    token = new_csrf_token()
    response.set_cookie(
        settings.csrf_cookie_name,
        token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    return token


def require_csrf(request: Request) -> None:
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()

    if request.method.upper() in SAFE_METHODS:
        return
    if settings.session_cookie_name not in request.cookies:
        return

    require_csrf_token(request)


def require_csrf_token(request: Request) -> None:
    """Exige doble envío incluso antes de autenticar (p. ej. login)."""
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    cookie_token = request.cookies.get(settings.csrf_cookie_name)
    header_token = request.headers.get(CSRF_HEADER)
    if not cookie_token or not header_token:
        raise ForbiddenError(
            "CSRF_TOKEN_MISSING",
            "Falta el token de verificación de la solicitud. Recarga la página.",
        )

    # Comparación en tiempo constante: comparar con == filtra información por
    # el tiempo de respuesta.
    if not secrets.compare_digest(cookie_token, header_token):
        raise ForbiddenError(
            "CSRF_TOKEN_INVALID",
            "El token de verificación no corresponde a esta sesión.",
        )
