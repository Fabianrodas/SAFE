"""Closed response contracts for the financial administration catalog."""

from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict

from app.modules.admin.financial_catalog_schemas import (
    CompanySize,
    FinancialBlock,
    FinancialDataType,
    IndicatorFactor,
)


class _ClosedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminFinancialConceptResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    bloque: FinancialBlock
    descripcion: str | None
    tipo_dato: FinancialDataType
    unidad: str | None
    es_universal: bool
    obligatorio: bool
    regla_validacion: dict[str, Any]
    orden_visualizacion: int
    activo: bool
    created_at: datetime
    updated_at: datetime
    created_by: str | None
    updated_by: str | None


class AdminFinancialClusterConceptResponse(_ClosedResponse):
    id: str
    cluster_id: str
    concepto_financiero_id: str
    obligatorio: bool
    created_at: datetime


class AdminFinancialMagnitudeResponse(_ClosedResponse):
    id: str
    cluster_id: str | None
    codigo: str
    nombre: str
    expresion: str
    version: str
    formula_validada: bool
    descripcion: str | None
    activo: bool
    created_at: datetime
    updated_at: datetime
    created_by: str | None
    updated_by: str | None


class AdminFinancialIndicatorResponse(_ClosedResponse):
    id: str
    codigo: str
    factor: IndicatorFactor
    nombre: str
    descripcion: str | None
    formula: str
    formula_validada: bool
    interpretacion: str | None
    unidad: str | None
    fuente: str | None
    fase: str
    version_formula: str
    peso_salud_financiera: str | None
    activo: bool
    created_at: datetime
    updated_at: datetime
    created_by: str | None
    updated_by: str | None
    umbral_bueno: str | None
    umbral_regular: str | None
    mejor_si_mayor: bool | None


class AdminFinancialClusterIndicatorResponse(_ClosedResponse):
    id: str
    cluster_id: str
    indicador_id: str
    es_principal: bool
    activo: bool
    created_at: datetime


class AdminFinancialBenchmarkResponse(_ClosedResponse):
    id: str
    indicador_id: str
    cluster_id: str
    banda_tamano: CompanySize
    periodo_referencia: date
    fuente: str | None
    cantidad_muestra: int | None
    percentil_10: str
    percentil_25: str
    percentil_50: str
    percentil_75: str
    percentil_90: str
    vigente_desde: date | None
    vigente_hasta: date | None
    activo: bool
    created_at: datetime
    updated_at: datetime
    created_by: str | None
    updated_by: str | None


class AdminFinancialClusterResponse(_ClosedResponse):
    id: str
    nombre: str
    codigo: str
    descripcion: str | None
    activo: bool


class AdminFinancialAuditResponse(_ClosedResponse):
    id: str
    usuario_id: str | None
    usuario_correo: str | None
    tabla_afectada: str
    registro_id: str
    accion: str
    valores_anteriores: dict[str, Any] | None
    valores_nuevos: dict[str, Any] | None
    created_at: datetime


class AdminFinancialCatalogResponse(_ClosedResponse):
    concepts: list[AdminFinancialConceptResponse]
    cluster_concepts: list[AdminFinancialClusterConceptResponse]
    magnitudes: list[AdminFinancialMagnitudeResponse]
    indicators: list[AdminFinancialIndicatorResponse]
    cluster_indicators: list[AdminFinancialClusterIndicatorResponse]
    benchmarks: list[AdminFinancialBenchmarkResponse]
    clusters: list[AdminFinancialClusterResponse]
    audits: list[AdminFinancialAuditResponse]
    current_date: date | None
