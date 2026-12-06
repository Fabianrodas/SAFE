"""Atajo de desarrollo: último enlace de verificación del buzón local de correo.

Mientras no haya proveedor de correo (D07), en `local` los correos se escriben en
`backend/.email-sink/`. Este router solo se monta con `SAFE_ENVIRONMENT=local` y el
buzón de archivos; en cualquier otro entorno la ruta no existe.
"""

import ipaddress
import json
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError, NotFoundError

router = APIRouter(prefix="/dev", tags=["desarrollo"])


class VerificacionLocal(BaseModel):
    # Ruta relativa para abrirla en el mismo origen del frontend.
    ruta: str


class AvisoLocal(BaseModel):
    asunto: str
    mensaje: str


def _require_local_client(request: Request) -> None:
    host = request.client.host if request.client else ""
    try:
        address = ipaddress.ip_address(host.split("%", 1)[0])
    except ValueError:
        address = None
    if address is None or not address.is_loopback:
        raise ForbiddenError(
            "DEV_EMAIL_LOCAL_ONLY", "El buzón local solo está disponible desde este equipo."
        )


def _last_local_route(directory: Path, email: str, field: str) -> VerificacionLocal:
    files = (
        sorted(directory.glob("*.json"), key=lambda path: path.stat().st_mtime, reverse=True)
        if directory.exists()
        else []
    )
    searched_email = email.strip().casefold()
    for path in files:
        try:
            message = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        url = message.get(field)
        if url and str(message.get("to", "")).casefold() == searched_email:
            parts = urlsplit(str(url))
            if (
                parts.scheme not in ("http", "https")
                or not parts.path.startswith("/")
                or parts.path.startswith("//")
            ):
                continue
            route = parts.path
            if parts.query:
                route += f"?{parts.query}"
            if parts.fragment:
                route += f"#{parts.fragment}"
            return VerificacionLocal(ruta=route)
    raise NotFoundError("DEV_EMAIL_NOT_FOUND", "No hay un correo local para esta cuenta.")


@router.get("/correos/verificacion", response_model=VerificacionLocal)
def ultima_verificacion(
    correo: Annotated[str, Query(min_length=3, max_length=320)],
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
) -> VerificacionLocal:
    _require_local_client(request)
    return _last_local_route(settings.email_sink_dir, correo, "verification_url")


@router.get("/correos/activacion-colaborador", response_model=VerificacionLocal)
def ultima_activacion_colaborador(
    correo: Annotated[str, Query(min_length=3, max_length=320)],
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
) -> VerificacionLocal:
    _require_local_client(request)
    return _last_local_route(settings.email_sink_dir, correo, "activation_url")


@router.get("/correos/restablecimiento", response_model=VerificacionLocal)
def ultimo_restablecimiento(
    correo: Annotated[str, Query(min_length=3, max_length=320)],
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
) -> VerificacionLocal:
    _require_local_client(request)
    return _last_local_route(settings.email_sink_dir, correo, "password_reset_url")


@router.get("/correos/aviso-postulacion", response_model=AvisoLocal)
def ultimo_aviso_postulacion(
    correo: Annotated[str, Query(min_length=3, max_length=320)],
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
) -> AvisoLocal:
    _require_local_client(request)
    directory = settings.email_sink_dir
    files = (
        sorted(directory.glob("*.json"), key=lambda path: path.stat().st_mtime, reverse=True)
        if directory.exists()
        else []
    )
    searched_email = correo.strip().casefold()
    for path in files:
        try:
            message = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if (
            str(message.get("to", "")).casefold() == searched_email
            and message.get("subject") == "Resultado de tu postulación a SAFE"
            and message.get("notification")
        ):
            return AvisoLocal(asunto=message["subject"], mensaje=message["notification"])
    raise NotFoundError(
        "DEV_EMAIL_NOT_FOUND", "No hay un aviso local de postulación para esta cuenta."
    )
