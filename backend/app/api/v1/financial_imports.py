"""Import of company statements from spreadsheets: template, preview and save."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.formparsers import MultiPartException

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import BadRequestError, PayloadTooLargeError, UnprocessableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.finance.importing.esquemas import (
    GuardarImportacion,
    ImportacionGuardada,
    OpcionesImportacion,
    VistaPreviaImportacion,
)
from app.modules.finance.importing.lectura import MAX_BYTES
from app.modules.finance.importing.servicio import (
    guardar_importacion,
    plantilla_financiera,
    previsualizar_importacion,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/companies/{company_id}/financial-imports", tags=["financial-imports"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]

MAX_ARCHIVOS = 2
_MAX_OPCIONES = 512 * 1024
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _formulario_invalido() -> BadRequestError:
    return BadRequestError(
        "FINANCIAL_IMPORT_FORM_INVALID",
        "No pudimos leer los archivos enviados. Inténtalo de nuevo.",
    )


@router.get(
    "/template",
    summary="Descargar la plantilla de Excel para cargar estados financieros",
    response_class=Response,
    responses={200: {"content": {_XLSX: {"schema": {"type": "string", "format": "binary"}}}}},
)
async def get_financial_import_template(
    company_id: UUID, uow: Uow, authenticated: CurrentSession
) -> Response:
    contenido = await plantilla_financiera(uow.session, authenticated.user_id, company_id)
    return Response(
        contenido,
        media_type=_XLSX,
        headers={
            "Content-Disposition": 'attachment; filename="safe-estados-financieros.xlsx"',
            "Cache-Control": "no-store",
        },
    )


@router.post(
    "/preview",
    response_model=VistaPreviaImportacion,
    summary="Leer estados financieros sin guardarlos",
)
async def post_financial_import_preview(
    company_id: UUID,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> VistaPreviaImportacion:
    demasiado_grande = PayloadTooLargeError(
        "FINANCIAL_IMPORT_TOO_LARGE", "Cada archivo puede pesar hasta 2 MB."
    )
    largo = request.headers.get("content-length", "")
    if largo.isdigit() and int(largo) > MAX_ARCHIVOS * MAX_BYTES + _MAX_OPCIONES:
        raise demasiado_grande
    try:
        async with request.form(
            max_files=MAX_ARCHIVOS, max_fields=1, max_part_size=_MAX_OPCIONES
        ) as form:
            if set(form.keys()) - {"archivos", "opciones"}:
                raise _formulario_invalido()
            archivos = []
            for archivo in form.getlist("archivos"):
                if not isinstance(archivo, UploadFile):
                    raise _formulario_invalido()
                contenido = await archivo.read(MAX_BYTES + 1)
                if len(contenido) > MAX_BYTES:
                    raise demasiado_grande
                archivos.append(((archivo.filename or "archivo")[:120], contenido))
            if not archivos:
                raise UnprocessableError(
                    "FINANCIAL_IMPORT_FILE_REQUIRED", "Elige al menos un archivo."
                )
            opciones = OpcionesImportacion.model_validate_json(str(form.get("opciones") or "{}"))
    except (MultiPartException, ValidationError) as exc:
        raise _formulario_invalido() from exc
    except StarletteHTTPException as exc:
        raise _formulario_invalido() from exc
    return await previsualizar_importacion(
        uow.session, authenticated.user_id, company_id, archivos, opciones
    )


@router.post(
    "",
    response_model=ImportacionGuardada,
    summary="Guardar los meses revisados y confirmar los elegidos",
)
async def post_financial_import(
    company_id: UUID,
    payload: GuardarImportacion,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> ImportacionGuardada:
    resultado = await guardar_importacion(uow.session, authenticated.user_id, company_id, payload)
    await uow.commit()
    return resultado
