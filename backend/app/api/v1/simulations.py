"""Company-owned simulation execution and immutable history endpoints."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, StrictStr, field_validator

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.simulations.contratacion_schemas import DetalleContratacion
from app.modules.simulations.execution import (
    create_simulation,
    get_simulation_detail,
    list_simulations,
)

router = APIRouter(prefix="/companies", tags=["simulations"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class SimulationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenario_id: UUID
    inputs: dict[StrictStr, Decimal] = Field(max_length=100)
    registro_financiero_base_id: UUID | None = None

    @field_validator("inputs", mode="before")
    @classmethod
    def validate_numeric_inputs(cls, value: object) -> object:
        if isinstance(value, dict):
            if any(not isinstance(code, str) or not code or len(code) > 50 for code in value):
                raise ValueError("Las claves de entrada no cumplen el esquema del escenario.")
            if any(
                isinstance(item, bool) or not isinstance(item, (int, float, Decimal))
                for item in value.values()
            ):
                raise ValueError("Las entradas deben ser valores numéricos.")
        return value


class SimulationInputSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    tipo_dato: Literal["NUMERO", "PORCENTAJE", "MONEDA"]
    unidad: str | None
    value: Decimal
    valor_minimo: Decimal | None
    valor_maximo: Decimal | None
    obligatoria: bool


class SimulationResultSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    tipo_resultado: Literal["NUMERO", "PORCENTAJE", "MONEDA"]
    unidad: str | None
    value: Decimal
    formula_sha256: str
    formula_validada: bool
    version_formula: int = Field(ge=1)
    nivel_riesgo: None
    explicacion: str
    recomendacion: None


class SimulationSystemParameterSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    codigo: str
    nombre: str
    valor: StrictStr
    unidad: str | None
    fuente: str
    vigente_desde: date | None
    vigente_hasta: date | None


class SimulationFinancialBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    periodo: date
    version: int = Field(ge=1)


class SimulationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    empresa_id: UUID
    escenario_id: UUID
    codigo_escenario: str
    nombre_escenario: str
    categoria_escenario: Literal["FINANCIERO", "TRIBUTARIO", "LABORAL", "SOCIETARIO"]
    created_at: datetime
    completed_at: datetime
    inputs: list[SimulationInputSnapshot]
    results: list[SimulationResultSnapshot]
    parametros_sistema: list[SimulationSystemParameterSnapshot]
    detalle_mensual: DetalleContratacion | None
    base_financiera: SimulationFinancialBase | None
    baseline_comparison_status: Literal["NOT_CONFIGURED"]
    baseline_comparison: None
    disclaimer: str


@router.post(
    "/{company_id}/simulations",
    response_model=SimulationResponse,
    status_code=201,
    summary="Ejecutar y guardar una simulación con una fórmula validada",
)
async def create_company_simulation(
    company_id: UUID,
    payload: SimulationCreateRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
) -> SimulationResponse:
    result = await create_simulation(
        uow.session,
        authenticated.user_id,
        company_id,
        payload.scenario_id,
        payload.inputs,
        registro_financiero_base_id=payload.registro_financiero_base_id,
    )
    response = SimulationResponse.model_validate(result)
    await uow.commit()
    return response


@router.get(
    "/{company_id}/simulations/{simulation_id}",
    response_model=SimulationResponse,
    summary="Consultar el resultado inmutable de una simulación propia",
)
async def get_company_simulation(
    company_id: UUID,
    simulation_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> SimulationResponse:
    result = await get_simulation_detail(
        uow.session, authenticated.user_id, company_id, simulation_id
    )
    return SimulationResponse.model_validate(result)


class SimulationHistoryPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[SimulationResponse]
    total: int
    page: int
    page_size: int


@router.get(
    "/{company_id}/simulations",
    response_model=SimulationHistoryPage,
    summary="Listar el historial de simulaciones de la empresa propia",
)
async def list_company_simulations(
    company_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 20,
) -> SimulationHistoryPage:
    result = await list_simulations(
        uow.session, authenticated.user_id, company_id, page=page, page_size=page_size
    )
    return SimulationHistoryPage.model_validate(result)
