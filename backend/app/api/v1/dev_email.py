"""Atajo de desarrollo: último enlace de verificación del buzón local de correo.

Mientras no haya proveedor de correo (D07), en `local` los correos se escriben en
`backend/.email-sink/`. Este router solo se monta con `SAFE_ENVIRONMENT=local` y el
buzón de archivos; en cualquier otro entorno la ruta no existe.
"""

import json
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.core.errors import NotFoundError

router = APIRouter(prefix="/dev", tags=["desarrollo"])


class VerificacionLocal(BaseModel):
    # Ruta relativa ("/signup?token=…") para abrirla en el mismo origen del frontend.
    ruta: str


@router.get("/correos/verificacion", response_model=VerificacionLocal)
def ultima_verificacion(
    correo: Annotated[str, Query(min_length=3, max_length=320)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> VerificacionLocal:
    directorio = settings.email_sink_dir
    archivos = (
        sorted(directorio.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
        if directorio.exists()
        else []
    )
    buscado = correo.strip().lower()
    for archivo in archivos:
        try:
            mensaje = json.loads(archivo.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        url = mensaje.get("verification_url")
        if url and str(mensaje.get("to", "")).lower() == buscado:
            partes = urlsplit(url)
            return VerificacionLocal(ruta=f"{partes.path}?{partes.query}")
    raise NotFoundError(
        "VERIFICATION_EMAIL_NOT_FOUND", "No hay un correo de verificación para esta cuenta."
    )
