"""Read-only demo endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.v1.auth import require_current_session
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.companies.schemas import CompanyDemoResponse
from app.modules.companies.tour import get_company_demo
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/tour", tags=["tour"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


@router.get(
    "/company-demo", response_model=CompanyDemoResponse, summary="Obtener marcador del tour Empresa"
)
async def get_company_demo_marker(uow: Uow, authenticated: CurrentSession) -> CompanyDemoResponse:
    return await get_company_demo(uow.session, authenticated.user_id)
