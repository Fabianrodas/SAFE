"""Strict request contracts for the administrator normative catalog."""

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class _NormativeWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class AdminNormativeNormWrite(_NormativeWrite):
    nombre: str = Field(min_length=1, max_length=200)
    tipo: str = Field(min_length=1, max_length=60)
    institucion: str = Field(min_length=1, max_length=160)
    numero: str | None = Field(default=None, max_length=80)
    url_fuente: str | None = Field(default=None, max_length=2000)
    fecha_publicacion: date | None = None
    fecha_vigencia: date | None = None
    estado: Literal["VIGENTE", "DEROGADA", "BORRADOR"] = "BORRADOR"


class AdminNormativeObligationWrite(_NormativeWrite):
    codigo: str = Field(min_length=2, max_length=50)
    nombre: str = Field(min_length=1, max_length=180)
    descripcion: str | None = None
    categoria: Literal["TRIBUTARIA", "LABORAL", "SOCIETARIA", "MUNICIPAL"]
    institucion: str | None = Field(default=None, max_length=160)
    periodicidad: Literal["MENSUAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL", "EVENTUAL"]
    usa_noveno_digito: bool = False
    permite_monto_estimado: bool = False
    activo: bool = True


class AdminNormativeRuleWrite(_NormativeWrite):
    obligacion_id: UUID
    norma_legal_id: UUID | None = None
    nombre: str = Field(min_length=1, max_length=180)
    descripcion: str | None = None
    tipo_contribuyente_id: UUID | None = None
    estructura_societaria_id: UUID | None = None
    actividad_economica_id: UUID | None = None
    cluster_id: UUID | None = None
    tamano_empresa: Literal["MICRO", "PEQUENA", "MEDIANA", "GRANDE"] | None = None
    requiere_contabilidad: bool | None = None
    requiere_declaracion_impuestos: bool | None = None
    requiere_agente_retencion: bool | None = None
    noveno_digito_desde: int | None = Field(default=None, ge=0, le=9)
    noveno_digito_hasta: int | None = Field(default=None, ge=0, le=9)
    formula_fecha: str | None = Field(default=None, max_length=2000)
    formula_fecha_validada: Literal[False] = False
    formula_monto: str | None = Field(default=None, max_length=2000)
    formula_monto_validada: Literal[False] = False
    prioridad: int = Field(default=1, ge=0, le=10000)
    vigente_desde: date
    vigente_hasta: date | None = None
    activo: bool = True


class AdminNormativeRuleReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    motivo: str = Field(min_length=10, max_length=2000)


class AdminNormativeRuleReviewWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: Literal["APROBAR", "DEVOLVER"]
    formula_fecha_validada: bool = False
    formula_monto_validada: bool = False
    motivo: str = Field(min_length=10, max_length=2000)


class AdminNormativeRulePublish(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    motivo: str = Field(min_length=10, max_length=2000)


class AdminNormativeParameterWrite(_NormativeWrite):
    norma_legal_id: UUID | None = None
    codigo: str = Field(min_length=2, max_length=60, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    nombre: str = Field(min_length=1, max_length=180)
    categoria: Literal["TRIBUTARIO", "LABORAL", "SOCIETARIO", "MUNICIPAL"]
    descripcion: str | None = None
    tipo_valor: Literal["NUMERO", "PORCENTAJE", "MONTO", "TEXTO", "TABLA"]
    valor: Any
    unidad: str | None = Field(default=None, max_length=30)
    fuente: str = Field(min_length=1, max_length=2000)
    vigente_desde: date
    vigente_hasta: date | None = None
    activo: bool = True
