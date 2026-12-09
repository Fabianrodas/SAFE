"""Closed response contracts for the administrative plan catalog."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class _ClosedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminPlanResponse(_ClosedResponse):
    id: str
    codigo: str
    nombre: str
    descripcion: str
    precio_mensual: str
    moneda: str
    dias_prueba: int = Field(ge=0)
    nivel_soporte: str
    renovacion_automatica_default: bool
    orden_visualizacion: int = Field(ge=0)
    activo: bool
    disponible_venta: bool
    disponible_comercialmente: bool
    updated_at: datetime
    users: int = Field(ge=0)
    suscripciones_protegidas: int = Field(ge=0)
    current_users: int = Field(ge=0)
    current_subscriptions: int = Field(ge=0)
    trial_users: int = Field(ge=0)
    trial_subscriptions: int = Field(ge=0)
    scheduled_users: int = Field(ge=0)
    scheduled_subscriptions: int = Field(ge=0)
    historical_users: int = Field(ge=0)
    pagos_pendientes: int = Field(ge=0)
    modules: list[str]
    limits: dict[str, int]


class AdminPlanModuleResponse(_ClosedResponse):
    codigo: str
    nombre: str
    descripcion: str | None


class AdminPlansCatalogResponse(_ClosedResponse):
    items: list[AdminPlanResponse]
    modules: list[AdminPlanModuleResponse]
    accounts_with_plan: int = Field(ge=0)


class AdminRolePermissionResponse(_ClosedResponse):
    codigo: str
    nombre: str
    permissions: list[str]


class AdminRolePermissionsResponse(_ClosedResponse):
    roles: list[AdminRolePermissionResponse]
