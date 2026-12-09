"""Download owner-scoped company data exports."""

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response

from app.api.v1.auth import require_current_session
from app.core.audit import record_system_log
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.exports.response_schemas import CompanyExportResponse
from app.modules.exports.service import build_company_export
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/companies", tags=["exports"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


@router.get(
    "/{company_id}/exports/{kind}",
    response_model=CompanyExportResponse,
    summary="Descargar una exportación JSON propia de una empresa",
    responses={
        401: {"description": "Sesión requerida"},
        403: {"description": "Rol no autorizado o falta entitlement"},
        404: {"description": "Empresa propia activa no encontrada"},
        413: {"description": "Se superó el límite del recurso"},
    },
)
async def download_company_export(
    company_id: UUID,
    kind: Literal["financial", "diagnostic", "simulation"],
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
) -> Response:
    content = await build_company_export(uow.session, authenticated.user_id, company_id, kind)
    await record_system_log(
        uow.session,
        action="DATA_EXPORT",
        module="COMPANY_EXPORT",
        actor_id=authenticated.user_id,
        ip=request.client.host if request.client is not None else None,
    )
    await uow.commit()
    filename = f"safe-{kind}-{datetime.now(UTC).date().isoformat()}.json"
    return Response(
        content=content,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
