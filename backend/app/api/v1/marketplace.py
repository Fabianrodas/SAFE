"""Company marketplace search API."""

from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.api.v1.auth import require_current_session
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.marketplace.schemas import MarketplaceSearchResponse
from app.modules.marketplace.search import search_marketplace_professionals

router = APIRouter(prefix="/marketplace", tags=["marketplace"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


@router.get(
    "/professionals",
    response_model=MarketplaceSearchResponse,
    summary="Buscar profesionales aprobados disponibles en el marketplace",
)
async def get_marketplace_professionals(
    uow: Uow,
    authenticated: CurrentSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    especialidad_id: UUID | None = None,
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"] | None = None,
    calificacion_minima: Annotated[Decimal | None, Query(ge=0, le=5)] = None,
    tarifa_maxima: Annotated[Decimal | None, Query(ge=0, le=1_000_000_000)] = None,
    orden: Literal[
        "RELEVANCIA",
        "MEJOR_CALIFICADOS",
        "MAS_RESENAS",
        "MENOR_PRECIO",
        "MAYOR_EXPERIENCIA",
    ] = "RELEVANCIA",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=24)] = 6,
) -> MarketplaceSearchResponse:
    return await search_marketplace_professionals(
        uow.session,
        authenticated.user_id,
        query=q,
        specialty_id=especialidad_id,
        modality=modalidad,
        minimum_rating=calificacion_minima,
        maximum_rate=tarifa_maxima,
        sort=orden,
        page=page,
        page_size=page_size,
    )
