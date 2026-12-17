"""Response contracts for the authenticated collaborator dashboard."""

from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, Field


class CollaboratorDashboardSeriesPoint(BaseModel):
    """A week of the month in progress, or a month in the longer views."""

    semana: int | None = Field(default=None, ge=1, le=4)
    mes: str | None = None
    valor: float


class CollaboratorDashboardMetric(BaseModel):
    clave: Literal["SERVICIOS", "HORAS", "TIEMPO_RESPUESTA", "TASA_ACEPTACION"]
    titulo: str
    unidad: str
    serie: list[CollaboratorDashboardSeriesPoint]
    total_actual: float
    total_anterior: float | None
    variacion: float | None
    menor_es_mejor: bool


class CollaboratorDashboardRecentRequest(BaseModel):
    empresa_nombre: str
    servicio_nombre: str | None
    fecha_preferida: date | None
    hora_preferida: time | None
    created_at: datetime


class CollaboratorDashboardResponse(BaseModel):
    vista: Literal["MES", "YTD", "MAT"]
    desde: date
    hasta: date
    anterior_desde: date
    anterior_hasta: date
    comparable: bool
    solicitudes_pendientes: int
    citas_este_mes: int
    servicios_completados: int
    calificacion_promedio: float | None
    cantidad_resenas: int
    metricas: list[CollaboratorDashboardMetric]
    solicitud_reciente: CollaboratorDashboardRecentRequest | None
