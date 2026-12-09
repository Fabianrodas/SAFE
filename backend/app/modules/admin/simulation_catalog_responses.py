"""Closed response contracts for the administrative simulation catalog."""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.modules.admin.normative_responses import AdminNormativeAuditResponse


class _ClosedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminSimulationVariableResponse(_ClosedResponse):
    id: str
    escenario_id: str
    codigo: str
    nombre: str
    descripcion: str | None = None
    tipo_dato: Literal["NUMERO", "PORCENTAJE", "MONEDA", "FECHA", "TEXTO", "BOOLEANO"]
    unidad: str | None = None
    valor_minimo: Decimal | None = None
    valor_maximo: Decimal | None = None
    obligatoria: bool
    orden_visualizacion: int
    activo: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
    estado_publicacion: Literal["PUBLICADO", "BORRADOR"] | None = None


class AdminSimulationResultResponse(_ClosedResponse):
    id: str
    escenario_id: str
    codigo: str
    nombre: str
    descripcion: str | None = None
    formula: str
    formula_validada: bool
    tipo_resultado: Literal["NUMERO", "PORCENTAJE", "MONEDA", "TEXTO"]
    unidad: str | None = None
    orden_visualizacion: int
    activo: bool
    version_formula: int
    created_at: datetime | None = None
    updated_at: datetime | None = None
    estado_publicacion: Literal["PUBLICADO", "BORRADOR"] | None = None


class AdminSimulationScenarioResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    categoria: Literal["FINANCIERO", "TRIBUTARIO", "LABORAL", "SOCIETARIO"]
    descripcion: str | None = None
    activo: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
    created_by: UUID | None = None
    updated_by: UUID | None = None
    estado_publicacion: Literal["PUBLICADO", "BORRADOR"]
    publicable: bool | None = None
    variables: list[AdminSimulationVariableResponse] | None = None
    resultados: list[AdminSimulationResultResponse] | None = None


class AdminSimulationCatalogResponse(_ClosedResponse):
    scenarios: list[AdminSimulationScenarioResponse]
    audits: list[AdminNormativeAuditResponse]
