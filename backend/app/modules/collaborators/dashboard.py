"""Efficient, profile-scoped aggregates used by the collaborator dashboard."""

import math
from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.collaborators.dashboard_schemas import (
    CollaboratorDashboardMetric,
    CollaboratorDashboardResponse,
    CollaboratorDashboardSeriesPoint,
)
from app.modules.collaborators.profile import _require_own_profile

_DASHBOARD_AGGREGATE = text(
    """
    WITH appointment_week AS (
        SELECT to_char(local_values.fecha_inicio, 'YYYY-MM') AS periodo,
               least(4, ceil(extract(day FROM local_values.fecha_inicio) / 7.0)::integer) AS semana,
               count(*) AS servicios,
               coalesce(sum(extract(epoch FROM (appointment.fecha_fin - appointment.fecha_inicio))
                            / 3600.0), 0) AS horas
        FROM public.cita AS appointment
        CROSS JOIN LATERAL (
            SELECT appointment.fecha_inicio AT TIME ZONE :timezone AS fecha_inicio
        ) AS local_values
        WHERE appointment.colaborador_id=:collaborator_id
          AND appointment.estado='COMPLETADA'
          AND appointment.fecha_inicio >= :previous_start
          AND appointment.fecha_inicio < :next_start
        GROUP BY periodo, semana
    ), response_week AS (
        SELECT to_char(local_values.fecha_respuesta, 'YYYY-MM') AS periodo,
               least(4, ceil(extract(day FROM local_values.fecha_respuesta)
                            / 7.0)::integer) AS semana,
               count(*) AS respondidas,
               coalesce(sum(extract(epoch FROM (request.fecha_respuesta - request.created_at))
                            / 3600.0), 0) AS horas_respuesta,
               count(*) FILTER (
                   WHERE request.estado=ANY(ARRAY['ACEPTADA','CONTACTO_LIBERADO','FINALIZADA'])
               ) AS aceptadas
        FROM public.solicitud_contacto AS request
        CROSS JOIN LATERAL (
            SELECT request.fecha_respuesta AT TIME ZONE :timezone AS fecha_respuesta
        ) AS local_values
        WHERE request.colaborador_id=:collaborator_id
          AND request.fecha_respuesta IS NOT NULL
          AND request.fecha_respuesta >= :previous_start
          AND request.fecha_respuesta < :next_start
        GROUP BY periodo, semana
    ), recent_request AS (
        SELECT request.solicitud_contacto_id AS id,
               coalesce(nullif(company.nombre_comercial, ''), company.razon_social, 'Empresa')
                   AS empresa_nombre,
               service.nombre AS servicio_nombre,
               request.fecha_preferida,
               request.hora_preferida,
               request.created_at
        FROM public.solicitud_contacto AS request
        JOIN public.empresa AS company ON company.empresa_id=request.empresa_id
        LEFT JOIN public.servicio_profesional AS service
          ON service.servicio_id=request.servicio_id
         AND service.colaborador_id=request.colaborador_id
        WHERE request.colaborador_id=:collaborator_id AND request.estado='ENVIADA'
        ORDER BY request.created_at DESC, request.solicitud_contacto_id DESC
        LIMIT 1
    )
    SELECT
        (SELECT count(*) FROM public.solicitud_contacto AS request
         WHERE request.colaborador_id=:collaborator_id AND request.estado='ENVIADA')
            AS solicitudes_pendientes,
        (SELECT count(*) FROM public.cita AS appointment
         WHERE appointment.colaborador_id=:collaborator_id
           AND appointment.estado=ANY(ARRAY['PROGRAMADA','CONFIRMADA'])
           AND appointment.fecha_inicio >= :current_start
           AND appointment.fecha_inicio < :next_start) AS citas_este_mes,
        (SELECT count(*) FROM public.cita AS appointment
         WHERE appointment.colaborador_id=:collaborator_id
           AND appointment.estado='COMPLETADA') AS servicios_completados,
        (SELECT round(avg(review.calificacion)::numeric, 1)
         FROM public.resena_colaborador AS review
         JOIN public.solicitud_contacto AS request
           ON request.solicitud_contacto_id=review.solicitud_contacto_id
         WHERE request.colaborador_id=:collaborator_id AND review.estado='PUBLICADA')
            AS calificacion_promedio,
        (SELECT count(*)
         FROM public.resena_colaborador AS review
         JOIN public.solicitud_contacto AS request
           ON request.solicitud_contacto_id=review.solicitud_contacto_id
         WHERE request.colaborador_id=:collaborator_id AND review.estado='PUBLICADA')
            AS cantidad_resenas,
        coalesce((SELECT jsonb_agg(jsonb_build_object(
            'periodo', periodo, 'semana', semana, 'servicios', servicios, 'horas', horas
        ) ORDER BY periodo, semana) FROM appointment_week), '[]'::jsonb) AS citas_por_semana,
        coalesce((SELECT jsonb_agg(jsonb_build_object(
            'periodo', periodo, 'semana', semana, 'respondidas', respondidas,
            'horas_respuesta', horas_respuesta, 'aceptadas', aceptadas
        ) ORDER BY periodo, semana) FROM response_week), '[]'::jsonb) AS respuestas_por_semana,
        (SELECT id FROM recent_request) AS solicitud_reciente_id,
        (SELECT empresa_nombre FROM recent_request) AS empresa_nombre,
        (SELECT servicio_nombre FROM recent_request) AS servicio_nombre,
        (SELECT fecha_preferida FROM recent_request) AS fecha_preferida,
        (SELECT hora_preferida FROM recent_request) AS hora_preferida,
        (SELECT created_at FROM recent_request) AS solicitud_created_at
    """
)


def _dashboard_now(timezone: ZoneInfo) -> datetime:
    return datetime.now(timezone)


def _month_start(year: int, month: int, timezone: ZoneInfo) -> datetime:
    return datetime(year, month, 1, tzinfo=timezone)


def _period_bounds(
    as_of: datetime, timezone: ZoneInfo
) -> tuple[datetime, datetime, datetime, str, str]:
    if as_of.tzinfo is None:
        raise ValueError("Dashboard reference time must include a timezone.")
    local_date = as_of.astimezone(timezone).date()
    if local_date.month == 1:
        previous_year, previous_month = local_date.year - 1, 12
    else:
        previous_year, previous_month = local_date.year, local_date.month - 1
    if local_date.month == 12:
        next_year, next_month = local_date.year + 1, 1
    else:
        next_year, next_month = local_date.year, local_date.month + 1
    current_start = _month_start(local_date.year, local_date.month, timezone)
    previous_start = _month_start(previous_year, previous_month, timezone)
    next_start = _month_start(next_year, next_month, timezone)
    return (
        previous_start,
        current_start,
        next_start,
        current_start.strftime("%Y-%m"),
        previous_start.strftime("%Y-%m"),
    )


def _number(value: object) -> float:
    if isinstance(value, (int, float, Decimal)):
        return float(value)
    return 0.0


def _round_one(value: float) -> float:
    # All dashboard values are non-negative; this matches the UI's Math.round(... * 10) / 10.
    return math.floor(value * 10 + 0.5) / 10


def _variation(current: float, previous: float) -> float | None:
    if previous == 0:
        return None
    # Math.floor(x + .5) preserves JavaScript's tie behavior, including negative changes.
    return math.floor(((current - previous) / previous) * 1000 + 0.5) / 10


def _metric(
    *,
    key: Literal["SERVICIOS", "HORAS", "TIEMPO_RESPUESTA", "TASA_ACEPTACION"],
    title: str,
    unit: str,
    current: float,
    previous: float,
    series: list[CollaboratorDashboardSeriesPoint],
    lower_is_better: bool = False,
) -> CollaboratorDashboardMetric:
    return CollaboratorDashboardMetric(
        clave=key,
        titulo=title,
        unidad=unit,
        serie=series,
        total_este_mes=current,
        total_mes_anterior=previous,
        variacion=_variation(current, previous),
        menor_es_mejor=lower_is_better,
    )


def _make_metrics(
    row: RowMapping, current_period: str, previous_period: str
) -> list[CollaboratorDashboardMetric]:
    appointments = row["citas_por_semana"] or []
    responses = row["respuestas_por_semana"] or []
    service_month: dict[str, float] = {}
    hours_month: dict[str, float] = {}
    service_week: dict[str, dict[int, float]] = {}
    hours_week: dict[str, dict[int, float]] = {}
    for item in appointments:
        period = str(item["periodo"])
        week = int(item["semana"])
        services = _number(item["servicios"])
        hours = _number(item["horas"])
        service_month[period] = service_month.get(period, 0) + services
        hours_month[period] = hours_month.get(period, 0) + hours
        service_week.setdefault(period, {})[week] = services
        hours_week.setdefault(period, {})[week] = hours

    response_month: dict[str, dict[str, float]] = {}
    response_week: dict[str, dict[int, dict[str, float]]] = {}
    for item in responses:
        period = str(item["periodo"])
        week = int(item["semana"])
        aggregate = response_month.setdefault(period, {"count": 0, "hours": 0, "accepted": 0})
        week_aggregate = response_week.setdefault(period, {}).setdefault(
            week, {"count": 0, "hours": 0, "accepted": 0}
        )
        for target in (aggregate, week_aggregate):
            target["count"] += _number(item["respondidas"])
            target["hours"] += _number(item["horas_respuesta"])
            target["accepted"] += _number(item["aceptadas"])

    def average_response(period: str) -> float:
        aggregate = response_month.get(period)
        if aggregate is None or aggregate["count"] == 0:
            return 0
        return _round_one(aggregate["hours"] / aggregate["count"])

    def acceptance_rate(aggregate: dict[str, float] | None) -> float:
        if aggregate is None or aggregate["count"] == 0:
            return 0
        return _round_one(aggregate["accepted"] / aggregate["count"] * 100)

    response_series = [
        CollaboratorDashboardSeriesPoint(
            semana=week,
            valor=_round_one(aggregate["hours"] / aggregate["count"]),
        )
        for week, aggregate in sorted(response_week.get(current_period, {}).items())
        if aggregate["count"] > 0
    ]
    acceptance_series = [
        CollaboratorDashboardSeriesPoint(semana=week, valor=acceptance_rate(aggregate))
        for week, aggregate in sorted(response_week.get(current_period, {}).items())
        if aggregate["count"] > 0
    ]

    current_response = response_month.get(current_period)
    previous_response = response_month.get(previous_period)
    return [
        _metric(
            key="SERVICIOS",
            title="Servicios completados",
            unit="",
            current=service_month.get(current_period, 0),
            previous=service_month.get(previous_period, 0),
            series=[
                CollaboratorDashboardSeriesPoint(semana=week, valor=value)
                for week, value in sorted(service_week.get(current_period, {}).items())
            ],
        ),
        _metric(
            key="HORAS",
            title="Horas de asesoría",
            unit="h",
            current=_round_one(hours_month.get(current_period, 0)),
            previous=_round_one(hours_month.get(previous_period, 0)),
            series=[
                CollaboratorDashboardSeriesPoint(semana=week, valor=_round_one(value))
                for week, value in sorted(hours_week.get(current_period, {}).items())
            ],
        ),
        _metric(
            key="TIEMPO_RESPUESTA",
            title="Tiempo medio de respuesta",
            unit="h",
            current=average_response(current_period),
            previous=average_response(previous_period),
            series=response_series,
            lower_is_better=True,
        ),
        _metric(
            key="TASA_ACEPTACION",
            title="Tasa de aceptación",
            unit="%",
            current=acceptance_rate(current_response),
            previous=acceptance_rate(previous_response),
            series=acceptance_series,
        ),
    ]


async def get_own_collaborator_dashboard(
    session: AsyncSession, user_id: UUID
) -> CollaboratorDashboardResponse:
    profile = await _require_own_profile(session, user_id)
    timezone = ZoneInfo(profile["zona_horaria"])
    now = _dashboard_now(timezone)
    previous_start, current_start, next_start, current_period, previous_period = _period_bounds(
        now, timezone
    )
    row = (
        (
            await session.execute(
                _DASHBOARD_AGGREGATE,
                {
                    "collaborator_id": profile["id"],
                    "timezone": timezone.key,
                    "previous_start": previous_start,
                    "current_start": current_start,
                    "next_start": next_start,
                },
            )
        )
        .mappings()
        .one()
    )
    recent_request = None
    if row["solicitud_reciente_id"] is not None:
        recent_request = {
            "empresa_nombre": row["empresa_nombre"],
            "servicio_nombre": row["servicio_nombre"],
            "fecha_preferida": row["fecha_preferida"],
            "hora_preferida": row["hora_preferida"],
            "created_at": row["solicitud_created_at"],
        }
    rating = row["calificacion_promedio"]
    if isinstance(rating, Decimal):
        rating = float(rating)
    return CollaboratorDashboardResponse(
        periodo_actual=current_period,
        periodo_anterior=previous_period,
        solicitudes_pendientes=int(row["solicitudes_pendientes"]),
        citas_este_mes=int(row["citas_este_mes"]),
        servicios_completados=int(row["servicios_completados"]),
        calificacion_promedio=rating,
        cantidad_resenas=int(row["cantidad_resenas"]),
        metricas=_make_metrics(row, current_period, previous_period),
        solicitud_reciente=recent_request,
    )
