"""Contract for the evidence-only financial diagnostic read model."""

from datetime import date, datetime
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
    estado_calculo: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    formula_version: str
    formula: str


class DiagnosticFactorScore(BaseModel):
    model_config = ConfigDict(extra="forbid")

    factor: str
    score: Decimal
    weight: Decimal


class DiagnosticSemaphoreCounts(BaseModel):
    model_config = ConfigDict(extra="forbid")

    verde: int
    amarillo: int
    rojo: int
    no_disponible: int
    no_interpretable: int


class DiagnosticMethodology(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int
    validated: bool
    approved_at: datetime | None


class CompanyDiagnosticResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    company_id: UUID
    status: Literal["NO_FINANCIAL_DATA", "REGLAS_NO_VALIDADA", "CALCULADO"]
    financial_record: DiagnosticFinancialRecord | None
    score: Decimal | None
    score_label: Literal["Saludable", "Estable", "En riesgo", "Crítico"] | None
    factors: list[DiagnosticFactorScore]
    semaphore_counts: DiagnosticSemaphoreCounts
    methodology: DiagnosticMethodology
    coverage: DiagnosticCoverage
    strengths: list[str]
    risks: list[str]
    recommendations: list[str]
    professional_review_required: Literal[None]
    professional_review_status: Literal["NOT_CONFIGURED"]
    evidence: list[DiagnosticEvidenceItem]
    disclaimer: str


class CompanyDashboardTrendPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    period: date
    income: Decimal
    expenses: Decimal
    net_income: Decimal
    income_previous_year: Decimal | None


class CompanyDashboardFinancial(BaseModel):
    model_config = ConfigDict(extra="forbid")

    has_data: bool
    latest_period: date | None
    latest_data_quality: Literal["CIERRE_CONFIRMADO", "SIN_ACTIVIDAD_CONFIRMADA"] | None
    trend: list[CompanyDashboardTrendPoint]


class CompanyDashboardObligation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    name: str
    period: date
    due_date: date
    estimated_amount: Decimal | None
    status: Literal["PENDIENTE", "PROXIMA", "VENCIDA"]


class CompanyDashboardIndicator(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    name: str
    value: Decimal | None
    unit: str | None
    better_if_higher: bool | None
    semaphore: Literal["VERDE", "AMARILLO", "ROJO", "NO_DISPONIBLE"] | None
    calculation_status: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    trend: Literal["up", "down"] | None


class CompanyDashboardObligations(BaseModel):
    model_config = ConfigDict(extra="forbid")

    outstanding_count: int
    upcoming_count: int
    items: list[CompanyDashboardObligation]


class CompanyDashboardKpis(BaseModel):
    model_config = ConfigDict(extra="forbid")

    monthly_income: Decimal | None
    income_change_percent: Decimal | None
    working_capital: Decimal | None
    next_obligation: CompanyDashboardObligation | None


class CompanyDashboardResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    company_id: UUID
    financial: CompanyDashboardFinancial
    kpis: CompanyDashboardKpis
    indicators: list[CompanyDashboardIndicator]
    obligations: CompanyDashboardObligations
