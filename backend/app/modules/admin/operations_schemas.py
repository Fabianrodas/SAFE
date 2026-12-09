"""Closed response contracts for administrative operations and alerts."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

OperationsTab = Literal["incidents", "logs", "audits"]


class _ClosedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AdminOperationalIncidentResponse(_ClosedResponse):
    id: str
    codigo: str
    codigo_error: str | None
    titulo: str
    descripcion: str
    modulo: str
    estado: Literal["ABIERTA", "REVISADA", "RESUELTA"]
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    log_id: str | None


class AdminOperationalLogResponse(_ClosedResponse):
    id: str
    usuario_id: str | None
    correo_usuario: str
    direccion_ip: str
    accion: str
    modulo: str
    created_at: datetime


class AdminOperationalAuditResponse(_ClosedResponse):
    id: str
    usuario_id: str | None
    tabla_afectada: str
    registro_id: str
    accion: Literal["INSERT", "UPDATE", "DELETE"]
    valores_anteriores: dict[str, Any] | None
    valores_nuevos: dict[str, Any] | None
    created_at: datetime


class AdminOperationsHasMore(_ClosedResponse):
    incidents: bool
    logs: bool
    audits: bool


class AdminIncidentStateTotals(_ClosedResponse):
    ABIERTA: int = Field(ge=0)
    REVISADA: int = Field(ge=0)
    RESUELTA: int = Field(ge=0)


class AdminOperationsTotals(_ClosedResponse):
    incidents: int = Field(ge=0)
    logs: int = Field(ge=0)
    audits: int = Field(ge=0)
    incident_states: AdminIncidentStateTotals


class AdminOperationFilterOptions(_ClosedResponse):
    status: list[str]
    secondary: list[str]


class AdminOperationsAuditResponse(_ClosedResponse):
    incidents: list[AdminOperationalIncidentResponse]
    logs: list[AdminOperationalLogResponse]
    audits: list[AdminOperationalAuditResponse]
    has_more: AdminOperationsHasMore
    totals: AdminOperationsTotals
    total: int | None
    filter_options: dict[OperationsTab, AdminOperationFilterOptions]
    next_cursor: str | None


class AdminSecurityAlertResponse(_ClosedResponse):
    id: str
    tipo: Literal["AUTENTICACION"]
    titulo: str
    descripcion: str
    gravedad: Literal["MEDIA", "ALTA"]
    estado: Literal["ABIERTA"]
    cuenta: Literal["No identificada"]
    direccion_ip: str
    ubicacion: Literal["No disponible"]
    created_at: datetime
    last_seen_at: datetime
    intentos: int = Field(ge=3)


class AdminSecurityAlertsResponse(_ClosedResponse):
    ventana_minutos: Literal[10]
    umbral_intentos: Literal[3]
    items: list[AdminSecurityAlertResponse]
