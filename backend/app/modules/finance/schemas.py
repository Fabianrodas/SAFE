"""Contract for the evidence-only financial diagnostic read model."""

from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class DiagnosticFinancialRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    periodo: date
    version: int


class DiagnosticCoverage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    available_indicators: int
    total_indicators: int
    percentage: Decimal | None


class DiagnosticEvidenceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    codigo: str
    factor: str
    nombre: str
    unidad: str | None
    valor: Decimal | None
    semaforo: str | None
    formula_version: str
    formula: str


class CompanyDiagnosticResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    company_id: UUID
    status: Literal["NO_FINANCIAL_DATA", "REGLAS_NO_VALIDADA"]
    financial_record: DiagnosticFinancialRecord | None
    score: Decimal | None
    coverage: DiagnosticCoverage
    strengths: list[str]
    risks: list[str]
    recommendations: list[str]
    professional_review_required: Literal[None]
    professional_review_status: Literal["NOT_CONFIGURED"]
    evidence: list[DiagnosticEvidenceItem]
    disclaimer: str
