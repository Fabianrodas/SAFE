"""Response contracts for the authenticated collaborator dashboard."""

from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, Field


class CollaboratorDashboardSeriesPoint(BaseModel):
    semana: int = Field(ge=1, le=4)
    valor: float


class CollaboratorDashboardMetric(BaseModel):
    clave: Literal["SERVICIOS", "HORAS", "TIEMPO_RESPUESTA", "TASA_ACEPTACION"]
    titulo: str
    unidad: str
    serie: list[CollaboratorDashboardSeriesPoint]
    total_este_mes: float
    total_mes_anterior: float
    variacion: float | None
    menor_es_mejor: bool


class CollaboratorDashboardRecentRequest(BaseModel):
    empresa_nombre: str
    servicio_nombre: str | None
    fecha_preferida: date | None
    hora_preferida: time | None
    created_at: datetime


class CollaboratorDashboardResponse(BaseModel):
    periodo_actual: str
    periodo_anterior: str
    solicitudes_pendientes: int
    citas_este_mes: int
    servicios_completados: int
    calificacion_promedio: float | None
    cantidad_resenas: int
    metricas: list[CollaboratorDashboardMetric]
    solicitud_reciente: CollaboratorDashboardRecentRequest | None
