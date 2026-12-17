"""Closed response contracts for administrative dashboard metrics."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class _ClosedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminDashboardTotals(_ClosedResponse):
    active_users: int = Field(ge=0)
    registered_companies: int = Field(ge=0)
    active_subscriptions: int = Field(ge=0)
    trial_subscriptions: int = Field(ge=0)
    simulated_subscriptions: int = Field(ge=0)
    validated_professionals: int = Field(ge=0)


class AdminDashboardMonthlyMetrics(_ClosedResponse):
    month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    registrations: int = Field(ge=0)
    eligible_company_registrations: int = Field(ge=0)
    paid_conversions: int = Field(ge=0)
    paid_subscriptions: int = Field(ge=0)
    trial_subscriptions: int = Field(ge=0)
    simulated_subscriptions: int = Field(ge=0)


class AdminDashboardComparison(_ClosedResponse):
    vista: Literal["MES", "YTD", "MAT"]
    desde: date
    hasta: date
    anterior_desde: date
    anterior_hasta: date
    registrations: int = Field(ge=0)
    registrations_previous: int | None = Field(ge=0)
    paid_subscriptions: int = Field(ge=0)
    paid_subscriptions_previous: int | None = Field(ge=0)


class AdminDashboardMetricsResponse(_ClosedResponse):
    totals: AdminDashboardTotals
    monthly: list[AdminDashboardMonthlyMetrics] = Field(min_length=12, max_length=12)
    comparisons: list[AdminDashboardComparison] = Field(min_length=3, max_length=3)
