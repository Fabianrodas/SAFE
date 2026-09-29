"""Stable API shapes for the company obligation applicability read model."""

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict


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
