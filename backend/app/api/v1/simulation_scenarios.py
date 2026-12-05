"""Authenticated, entitlement-aware simulation scenario catalog."""

from datetime import date
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, StrictStr

from app.api.v1.auth import require_current_session
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.simulations.catalog import get_published_scenario, list_published_scenarios

router = APIRouter(prefix="/simulation-scenarios", tags=["simulation-scenarios"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


class SimulationScenarioSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    categoria: str
    descripcion: str | None
    estado_publicacion: str


class SimulationVariable(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    descripcion: str | None
    tipo_dato: str
    unidad: str | None
    valor_minimo: Decimal | None
    valor_maximo: Decimal | None
    obligatoria: bool
    orden_visualizacion: int


class SimulationResultDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    descripcion: str | None
    formula_validada: bool
    tipo_resultado: str
    unidad: str | None
    orden_visualizacion: int


class SimulationSystemParameter(BaseModel):
    model_config = ConfigDict(extra="forbid")

    codigo: str
    nombre: str
    valor: StrictStr
    unidad: str | None
    fuente: str
    vigente_desde: date | None
    vigente_hasta: date | None


class SimulationScenarioDetail(SimulationScenarioSummary):
    variables: list[SimulationVariable]
    resultados: list[SimulationResultDefinition]
    parametros_sistema: list[SimulationSystemParameter]


@router.get("", response_model=list[SimulationScenarioSummary])
async def list_scenarios(uow: Uow, authenticated: CurrentSession) -> list[dict[str, object]]:
    return await list_published_scenarios(uow.session, authenticated.user_id)


@router.get("/{scenario_id}", response_model=SimulationScenarioDetail)
async def get_scenario(
    scenario_id: UUID, uow: Uow, authenticated: CurrentSession
) -> dict[str, object]:
    return await get_published_scenario(uow.session, authenticated.user_id, scenario_id)
