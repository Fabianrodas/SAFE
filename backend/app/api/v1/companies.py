"""Operaciones de onboarding de empresas."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import UnprocessableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.companies.catalogs import validate_ruc_format
from app.modules.companies.registration import list_owned_companies, register_company
from app.modules.companies.schemas import (
    CompanyRecordResponse,
    CompanyRegistrationRequest,
    CompanyRegistrationResponse,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/companies", tags=["companies"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get("", response_model=list[CompanyRecordResponse], summary="Consultar empresas propias")
async def get_companies(uow: Uow, authenticated: CurrentSession) -> list[CompanyRecordResponse]:
    return await list_owned_companies(uow.session, authenticated.user_id)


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
        raise UnprocessableError(
            validation.code or "RUC_FORMAT_INVALID",
            "El RUC debe contener 13 dígitos y terminar en 001.",
            field_errors={"ruc": ["El RUC no cumple el formato requerido."]},
        )
    result = await register_company(
        uow.session,
        authenticated.user_id,
        payload,
        ip=request.client.host if request.client is not None else None,
    )
    await uow.commit()
    return result
