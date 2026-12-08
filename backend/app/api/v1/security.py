"""Emisión del token CSRF que el frontend reenvía en cada mutación."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.core.csrf import TOKEN_BYTES, issue_csrf_cookie

router = APIRouter(tags=["security"])


class CsrfTokenResponse(BaseModel):
    csrf_token: str


@router.get(
    "/security/csrf-token",
    response_model=CsrfTokenResponse,
    summary="Emitir token CSRF",
)
def read_csrf_token(
    request: Request,
    response: Response,
    settings: Annotated[Settings, Depends(get_settings)],
) -> CsrfTokenResponse:
    """Devuelve el token y lo deja en cookie legible.

    El token no es un secreto frente al propio frontend: la protección viene de
    que un origen ajeno no puede leer esta respuesta ni la cookie. Si la cookie
    ya existe se reutiliza: rotarla en cada lectura hacía fallar con 403 la
    primera de dos mutaciones simultáneas. El login sí emite uno nuevo.
    """
    current = request.cookies.get(settings.csrf_cookie_name)
    if current and len(current) >= TOKEN_BYTES:
        return CsrfTokenResponse(csrf_token=current)
    return CsrfTokenResponse(csrf_token=issue_csrf_cookie(response, settings))
