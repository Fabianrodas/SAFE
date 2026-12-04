"""Stable API shapes for the company obligation applicability read model."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ApplicabilityResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    state: Literal["APLICA", "NO_APLICA", "INDETERMINADA"]
    reason: str | None
    rule_id: UUID | None


class ObligationCatalogItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    descripcion: str | None
    categoria: Literal["TRIBUTARIA", "LABORAL", "SOCIETARIA", "MUNICIPAL"]
    institucion: str | None
    periodicidad: Literal["MENSUAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL", "EVENTUAL"]
    usa_noveno_digito: bool
    permite_monto_estimado: bool
    applicability: ApplicabilityResult


class CompanyObligationApplicabilityResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    empresa_id: UUID
    as_of: date
    items: list[ObligationCatalogItem]


class GenerateObligationsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    periodo_desde: date
    periodo_hasta: date

    @model_validator(mode="after")
    def validate_period_range(self) -> "GenerateObligationsRequest":
        if self.periodo_desde.day != 1 or self.periodo_hasta.day != 1:
            raise ValueError("Los periodos deben iniciar el primer día del mes.")
        months = (self.periodo_hasta.year - self.periodo_desde.year) * 12 + (
            self.periodo_hasta.month - self.periodo_desde.month
        )
        if months < 0 or months > 11:
            raise ValueError("El rango debe abarcar entre uno y doce periodos mensuales.")
        return self


class SkippedObligation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    codigo: str
    reason: str


class GenerateObligationsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    created_count: int
    recalculated_count: int
    existing_count: int
    skipped: list[SkippedObligation]


class CompanyObligationItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    nombre: str
    categoria: Literal["TRIBUTARIA", "LABORAL", "SOCIETARIA", "MUNICIPAL"]
    periodicidad: Literal["MENSUAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL", "EVENTUAL"]
    periodo: date
    periodo_hasta: date
    fecha_limite: date
    fecha_calculada: date | None
    motivo_ajuste: str | None
    version_feriados: str | None
    estado_calculo: Literal["CALCULADA", "LEGACY_SIN_VERSION"]
    base_calculo: Decimal | None
    monto_estimado: Decimal | None
    estado: Literal["PENDIENTE", "PROXIMA", "VENCIDA", "CUMPLIDA", "NO_APLICA"]
    retirada_perfil_en: date | None
    motivo_retiro: (
        Literal[
            "PROFILE_MISMATCH",
            "PROFILE_PERIODICITY_CHANGED",
            "PROFILE_PERIODICITY_NOT_APPLICABLE",
        ]
        | None
    )
    fecha_cumplimiento: datetime | None
    notas: str | None
    recordatorio_activo: bool
    antelacion_dias: int | None


class CompanyObligationsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    empresa_id: UUID
    fecha_limite_desde: date
    fecha_limite_hasta: date
    items: list[CompanyObligationItem]


class CompleteObligationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notas: str | None = Field(default=None, max_length=2000)


class CompleteObligationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    estado: Literal["CUMPLIDA"]
    fecha_cumplimiento: datetime
    notas: str | None
    verificacion_externa: Literal[False]
    mensaje: str
