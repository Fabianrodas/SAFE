"""Company tutorial catalog endpoints."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.v1.auth import require_current_session
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.tutorials.catalog import list_company_tutorials

router = APIRouter(tags=["tutorials"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


class TutorialResponse(BaseModel):
    id: UUID
    titulo: str
    descripcion: str
    categoria: str
    url_video: str | None
    url_miniatura: str | None
    duracion_segundos: int | None
    orden_visualizacion: int
    published_at: str | None
    estado: str
    audiencia: str
    recurso_disponible: bool


@router.get(
    "/me/tutorials",
    response_model=list[TutorialResponse],
    summary="Tutoriales publicados para Empresa",
)
async def get_company_tutorials(uow: Uow, authenticated: CurrentSession) -> list[dict[str, object]]:
    return await list_company_tutorials(uow.session, authenticated.user_id)
