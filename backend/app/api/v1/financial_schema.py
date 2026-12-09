"""Authenticated financial input schema endpoint."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.v1.auth import require_current_session
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.finance.input_schema import get_company_input_schema
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(tags=["financial-input-schema"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


class FinancialConceptInput(BaseModel):
    id: UUID
    codigo: str
    nombre: str
    descripcion: str | None
    bloque: Literal[
        "ACTIVO",
        "PASIVO",
        "PATRIMONIO",
        "INGRESO",
        "COSTO",
        "GASTO",
        "FLUJO_EFECTIVO",
        "COMPLEMENTARIO",
    ]
    tipo_dato: Literal["NUMERICO", "TEXTO", "PORCENTAJE", "ENTERO"]
    unidad: str | None
    obligatorio: bool
    regla_validacion: dict[str, object]
    orden_visualizacion: int


class FinancialInputSchema(BaseModel):
    empresa_id: UUID
    cluster: str | None
    conceptos: list[FinancialConceptInput]


@router.get(
    "/me/financial-input-schema",
    response_model=FinancialInputSchema,
    summary="Consultar el esquema de captura financiera de la empresa activa",
)
async def my_financial_input_schema(uow: Uow, authenticated: CurrentSession) -> dict[str, object]:
    return await get_company_input_schema(
        uow.session,
        authenticated.user_id,
        authenticated.session_id,
        authenticated.active_company_id,
    )
