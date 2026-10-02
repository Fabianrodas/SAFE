"""Company tutorial catalog endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.v1.auth import require_current_session
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.tutorials.catalog import list_company_tutorials
from app.modules.tutorials.schemas import TutorialResponse

router = APIRouter(tags=["tutorials"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


@router.get(
    "/me/tutorials",
    response_model=list[TutorialResponse],
    summary="Tutoriales publicados para Empresa",
)
async def get_company_tutorials(uow: Uow, authenticated: CurrentSession) -> list[dict[str, object]]:
    return await list_company_tutorials(uow.session, authenticated.user_id)
