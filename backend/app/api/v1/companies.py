"""Operaciones de onboarding de empresas."""

from datetime import date, datetime
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import text

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import UnprocessableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.companies.catalogs import validate_ruc_format
from app.modules.companies.registration import (
    activate_company,
    list_owned_companies,
    register_company,
    update_company,
)
from app.modules.companies.schemas import (
    CompanyPatchRequest,
    CompanyRecordResponse,
    CompanyRegistrationRequest,
    CompanyRegistrationResponse,
)
from app.modules.finance.dashboard import get_company_dashboard
from app.modules.finance.diagnostics import get_company_diagnostic
from app.modules.finance.schemas import CompanyDashboardResponse, CompanyDiagnosticResponse
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.notifications.schemas import ReminderPatchRequest, ReminderResponse
from app.modules.notifications.service import update_reminder
from app.modules.obligations.catalog import get_company_obligation_applicability
from app.modules.obligations.instances import (
    complete_company_obligation,
    generate_company_obligations,
    get_company_obligation,
    list_company_obligations,
)
from app.modules.obligations.schemas import (
    CompanyObligationApplicabilityResponse,
    CompanyObligationItem,
    CompanyObligationsResponse,
    CompleteObligationRequest,
    CompleteObligationResponse,
    GenerateObligationsRequest,
    GenerateObligationsResponse,
)

router = APIRouter(prefix="/companies", tags=["companies"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get("", response_model=list[CompanyRecordResponse], summary="Consultar empresas propias")
async def get_companies(uow: Uow, authenticated: CurrentSession) -> list[CompanyRecordResponse]:
    active_id = await uow.session.scalar(
        text("SELECT empresa_activa_id FROM public.sesion_usuario WHERE sesion_id=:id"),
        {"id": authenticated.session_id},
    )
    return await list_owned_companies(uow.session, authenticated.user_id, active_id)


@router.get(
    "/{company_id}/dashboard",
    response_model=CompanyDashboardResponse,
    summary="Consultar resumen agregado de una empresa propia",
)
async def get_company_dashboard_endpoint(
    company_id: UUID, uow: Uow, authenticated: CurrentSession
) -> dict[str, object]:
    return await get_company_dashboard(uow.session, authenticated.user_id, company_id)


@router.get(
    "/{company_id}/diagnostic",
    response_model=CompanyDiagnosticResponse,
    summary="Consultar evidencia y cobertura del último periodo financiero confirmado",
)
async def get_company_diagnostic_endpoint(
    company_id: UUID, uow: Uow, authenticated: CurrentSession
) -> CompanyDiagnosticResponse:
    return await get_company_diagnostic(uow.session, authenticated.user_id, company_id)


@router.get(
    "/{company_id}/obligations/applicability",
    summary="Consultar obligaciones activas y reglas vigentes de una empresa propia",
    response_model=CompanyObligationApplicabilityResponse,
)
async def get_company_obligations_endpoint(
    company_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    as_of: date | None = None,
) -> dict[str, object]:
    return await get_company_obligation_applicability(
        uow.session, authenticated.user_id, company_id, as_of or date.today()
    )


@router.post(
    "/{company_id}/obligations/generate",
    response_model=GenerateObligationsResponse,
    summary="Generar de forma idempotente obligaciones respaldadas por reglas vigentes",
)
async def post_generate_company_obligations(
    company_id: UUID,
    payload: GenerateObligationsRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> GenerateObligationsResponse:
    result = await generate_company_obligations(
        uow.session, authenticated.user_id, company_id, payload
    )
    await uow.commit()
    return result


@router.get(
    "/{company_id}/obligations",
    response_model=CompanyObligationsResponse,
    summary="Listar obligaciones guardadas de una empresa propia",
)
async def get_company_obligations(
    company_id: UUID,
    fecha_limite_desde: date,
    fecha_limite_hasta: date,
    uow: Uow,
    authenticated: CurrentSession,
    as_of: date | None = None,
) -> dict[str, object]:
    return await list_company_obligations(
        uow.session,
        authenticated.user_id,
        company_id,
        fecha_limite_desde,
        fecha_limite_hasta,
        as_of or datetime.now(ZoneInfo("America/Guayaquil")).date(),
    )


@router.get(
    "/{company_id}/obligations/{obligation_id}",
    response_model=CompanyObligationItem,
    summary="Consultar una obligación propia por su identidad",
)
async def get_company_obligation_detail(
    company_id: UUID,
    obligation_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    as_of: date | None = None,
) -> dict[str, object]:
    return await get_company_obligation(
        uow.session,
        authenticated.user_id,
        company_id,
        obligation_id,
        as_of or datetime.now(ZoneInfo("America/Guayaquil")).date(),
    )


@router.patch(
    "/{company_id}/obligations/{obligation_id}/complete",
    response_model=CompleteObligationResponse,
    summary="Registrar que el usuario declara cumplida una obligación",
)
async def patch_complete_company_obligation(
    company_id: UUID,
    obligation_id: UUID,
    payload: CompleteObligationRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CompleteObligationResponse:
    result = await complete_company_obligation(
        uow.session, authenticated.user_id, company_id, obligation_id, payload
    )
    await uow.commit()
    return result


@router.patch(
    "/{company_id}/obligations/{obligation_id}/reminder",
    response_model=ReminderResponse,
    summary="Configurar recordatorio de una obligación propia",
)
async def patch_company_obligation_reminder(
    company_id: UUID,
    obligation_id: UUID,
    payload: ReminderPatchRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> ReminderResponse:
    result = await update_reminder(
        uow.session, authenticated.user_id, company_id, obligation_id, payload
    )
    await uow.commit()
    return result


@router.post(
    "",
    response_model=CompanyRegistrationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una empresa desde el onboarding",
)
async def create_company(
    payload: CompanyRegistrationRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CompanyRegistrationResponse:
    validation = validate_ruc_format(payload.ruc)
    if not validation.is_valid:
        messages = {
            "RUC_FORMAT_INVALID": "El RUC solo puede contener dígitos.",
            "RUC_LENGTH_INVALID": "El RUC debe tener 13 dígitos.",
            "RUC_ESTABLISHMENT_INVALID": "El establecimiento principal debe terminar en 001.",
            "RUC_PROVINCE_INVALID": (
                "Los dos primeros dígitos deben identificar una provincia válida del Ecuador."
            ),
        }
        message = messages.get(validation.code or "", "Revisa el formato del RUC.")
        raise UnprocessableError(
            validation.code or "RUC_FORMAT_INVALID",
            message,
            field_errors={"ruc": [message]},
        )
    result = await register_company(
        uow.session,
        authenticated.user_id,
        payload,
        session_id=authenticated.session_id,
        ip=request.client.host if request.client is not None else None,
    )
    await uow.commit()
    return result


@router.post("/{company_id}/activate", summary="Seleccionar empresa activa para esta sesión")
async def post_activate_company(
    company_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, UUID]:
    result = await activate_company(
        uow.session, authenticated.user_id, authenticated.session_id, company_id
    )
    await uow.commit()
    return {"active_company_id": result}


@router.patch(
    "/{company_id}", response_model=CompanyRecordResponse, summary="Editar empresa propia"
)
async def patch_company(
    company_id: UUID,
    payload: CompanyPatchRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CompanyRecordResponse:
    result = await update_company(uow.session, authenticated.user_id, company_id, payload)
    await uow.commit()
    return result
