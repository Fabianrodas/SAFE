"""Catálogos públicos y validaciones autenticadas de onboarding."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.ruc import validate_ruc_format
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.companies.catalogs import get_company_onboarding_catalogs
from app.modules.companies.schemas import (
    CompanyOnboardingCatalogResponse,
    RucFormatValidationRequest,
    RucFormatValidationResponse,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/catalogs", tags=["catalogs"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get("/company-onboarding", response_model=CompanyOnboardingCatalogResponse)
async def company_onboarding_catalogs(uow: Uow) -> CompanyOnboardingCatalogResponse:
    return await get_company_onboarding_catalogs(uow.session)


@router.post(
    "/company-onboarding/validate-ruc",
    response_model=RucFormatValidationResponse,
    status_code=status.HTTP_200_OK,
)
async def validate_company_ruc(
    payload: RucFormatValidationRequest,
    _authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> RucFormatValidationResponse:
    result = validate_ruc_format(payload.ruc)
    messages = {
        "RUC_FORMAT_INVALID": "El RUC solo puede contener dígitos.",
        "RUC_LENGTH_INVALID": "El RUC debe tener 13 dígitos.",
        "RUC_ESTABLISHMENT_INVALID": "El establecimiento principal debe terminar en 001.",
        "RUC_PROVINCE_INVALID": (
            "Los dos primeros dígitos deben identificar una provincia válida del Ecuador."
        ),
    }
    return RucFormatValidationResponse(
        is_valid=result.is_valid,
        normalized_ruc=result.normalized_ruc,
        code=result.code,
        message=(
            "Formato de RUC válido; esta verificación no confirma vigencia o asignación en el SRI."
            if result.is_valid
            else messages[result.code or "RUC_FORMAT_INVALID"]
        ),
    )
