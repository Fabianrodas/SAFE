"""Closed response contracts for the administrative normative catalog."""

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class _ClosedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminNormativeNormResponse(_ClosedResponse):
    id: str
    nombre: str
    tipo: str
    institucion: str
    numero: str | None = None
    url_fuente: str | None = None
    fecha_publicacion: date | None = None
    fecha_vigencia: date | None = None
    estado: Literal["VIGENTE", "DEROGADA", "BORRADOR"]
    created_at: datetime | None = None
    updated_at: datetime | None = None
    created_by: str | None = None
    updated_by: str | None = None


class AdminNormativeObligationResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    descripcion: str | None = None
    categoria: Literal["TRIBUTARIA", "LABORAL", "SOCIETARIA", "MUNICIPAL"]
    institucion: str | None = None
    periodicidad: Literal["MENSUAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL", "EVENTUAL"]
    usa_noveno_digito: bool
    permite_monto_estimado: bool
    activo: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
    created_by: str | None = None
    updated_by: str | None = None
    reglas_publicadas: int | None = Field(default=None, ge=0)
    reglas_pendientes: int | None = Field(default=None, ge=0)
    estado_reglas: Literal["PUBLICADA", "PENDIENTE_REVISION", "SIN_REGLA_PUBLICADA"] | None = None


class AdminNormativeRuleResponse(_ClosedResponse):
    id: str
    obligacion_id: str
    norma_legal_id: str | None = None
    nombre: str
    descripcion: str | None = None
    tipo_contribuyente_id: str | None = None
    estructura_societaria_id: str | None = None
    actividad_economica_id: str | None = None
    cluster_id: str | None = None
    tamano_empresa: Literal["MICRO", "PEQUENA", "MEDIANA", "GRANDE"] | None = None
    requiere_contabilidad: bool | None = None
    requiere_declaracion_impuestos: bool | None = None
    requiere_agente_retencion: bool | None = None
    noveno_digito_desde: int | None = None
    noveno_digito_hasta: int | None = None
    formula_fecha: str | None = None
    formula_fecha_validada: bool = False
    formula_monto: str | None = None
    formula_monto_validada: bool = False
    prioridad: int
    vigente_desde: date
    vigente_hasta: date | None = None
    activo: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
    created_by: str | None = None
    updated_by: str | None = None
    estado_publicacion: Literal["BORRADOR", "EN_REVISION", "PUBLICADA"]
    revision_solicitada_por: str | None = None
    revision_solicitada_en: datetime | None = None
    revisada_por: str | None = None
    revisada_en: datetime | None = None
    revision_aprobada: bool = False
    motivo_revision: str | None = None
    publicada_por: str | None = None
    publicada_en: datetime | None = None
    motivo_publicacion: str | None = None


class AdminNormativeParameterResponse(_ClosedResponse):
    id: str
    norma_legal_id: str | None = None
    codigo: str
    nombre: str
    categoria: Literal["TRIBUTARIO", "LABORAL", "SOCIETARIO", "MUNICIPAL"]
    descripcion: str | None = None
    tipo_valor: Literal["NUMERO", "PORCENTAJE", "MONTO", "TEXTO", "TABLA"]
    valor: Any
    unidad: str | None = None
    fuente: str | None = None
    vigente_desde: date | None = None
    vigente_hasta: date | None = None
    activo: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
    created_by: str | None = None
    updated_by: str | None = None


class AdminNormativeAuditResponse(_ClosedResponse):
    id: str
    usuario_id: str | None
    usuario_correo: str | None
    tabla_afectada: str
    registro_id: str
    accion: str
    valores_anteriores: dict[str, Any] | None
    valores_nuevos: dict[str, Any] | None
    created_at: datetime


class AdminNormativeCatalogResponse(_ClosedResponse):
    norms: list[AdminNormativeNormResponse]
    obligations: list[AdminNormativeObligationResponse]
    rules: list[AdminNormativeRuleResponse]
    parameters: list[AdminNormativeParameterResponse]
    audits: list[AdminNormativeAuditResponse]
    formulas_require_expert_review: bool
    current_date: date | None
