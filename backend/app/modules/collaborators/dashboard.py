"""Efficient, profile-scoped aggregates used by the collaborator dashboard."""

import math
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.periods import Vista, inicio_de, sumar_meses, un_anio_antes
from app.modules.collaborators.dashboard_schemas import (
    CollaboratorDashboardMetric,
    CollaboratorDashboardResponse,
    CollaboratorDashboardSeriesPoint,
)
from app.modules.collaborators.profile import _require_own_profile

_DASHBOARD_AGGREGATE = text(
    """
    WITH windows AS (
        SELECT * FROM (VALUES
            ('ACTUAL', CAST(:current_start AS timestamptz), CAST(:current_end AS timestamptz)),
            ('ANTERIOR', CAST(:previous_start AS timestamptz), CAST(:previous_end AS timestamptz))
        ) AS item(lado, desde, hasta)
    ), appointment_bucket AS (
        SELECT windows.lado, to_char(local_values.fecha, 'YYYY-MM') AS mes,
               least(4, ceil(extract(day FROM local_values.fecha) / 7.0)::integer) AS semana,
               count(*) AS servicios,
               coalesce(sum(extract(epoch FROM (appointment.fecha_fin - appointment.fecha_inicio))
                            / 3600.0), 0) AS horas
        FROM public.cita AS appointment
        JOIN windows ON appointment.fecha_inicio >= windows.desde
                    AND appointment.fecha_inicio < windows.hasta
        CROSS JOIN LATERAL (
            SELECT appointment.fecha_inicio AT TIME ZONE :timezone AS fecha
        ) AS local_values
        WHERE appointment.colaborador_id=:collaborator_id
          AND appointment.estado='COMPLETADA'
        GROUP BY windows.lado, mes, semana
    ), response_bucket AS (
        SELECT windows.lado, to_char(local_values.fecha, 'YYYY-MM') AS mes,
               least(4, ceil(extract(day FROM local_values.fecha) / 7.0)::integer) AS semana,
               count(*) AS respondidas,
               coalesce(sum(extract(epoch FROM (request.fecha_respuesta - request.created_at))
                            / 3600.0), 0) AS horas_respuesta,
               count(*) FILTER (
                   WHERE request.estado=ANY(ARRAY['ACEPTADA','CONTACTO_LIBERADO','FINALIZADA'])
               ) AS aceptadas
        FROM public.solicitud_contacto AS request
        JOIN windows ON request.fecha_respuesta >= windows.desde
                    AND request.fecha_respuesta < windows.hasta
        CROSS JOIN LATERAL (
            SELECT request.fecha_respuesta AT TIME ZONE :timezone AS fecha
        ) AS local_values
        WHERE request.colaborador_id=:collaborator_id
          AND request.fecha_respuesta IS NOT NULL
        GROUP BY windows.lado, mes, semana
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
           AND appointment.fecha_inicio >= :month_start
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
        (SELECT collaborator.created_at FROM public.colaborador AS collaborator
         WHERE collaborator.colaborador_id=:collaborator_id) AS colaborador_desde,
        coalesce((SELECT jsonb_agg(to_jsonb(item)) FROM appointment_bucket AS item),
                 '[]'::jsonb) AS citas,
        coalesce((SELECT jsonb_agg(to_jsonb(item)) FROM response_bucket AS item),
                 '[]'::jsonb) AS respuestas,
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


@dataclass(frozen=True)
class Periodos:
    """Local-time windows; the month in progress is compared up to the same day."""

    desde: date
    hasta: date
    anterior_desde: date
    anterior_hasta: date
    zona: ZoneInfo

    def _inicio_del_dia(self, dia: date) -> datetime:
        return datetime(dia.year, dia.month, dia.day, tzinfo=self.zona)

    def parametros(self) -> dict[str, datetime]:
        mes = self.hasta.replace(day=1)
        return {
            "current_start": self._inicio_del_dia(self.desde),
            "current_end": self._inicio_del_dia(self.hasta + timedelta(days=1)),
            "previous_start": self._inicio_del_dia(self.anterior_desde),
            "previous_end": self._inicio_del_dia(self.anterior_hasta + timedelta(days=1)),
            "month_start": self._inicio_del_dia(mes),
            "next_start": self._inicio_del_dia(sumar_meses(mes, 1)),
        }


def _periodos(vista: Vista, as_of: datetime, zona: ZoneInfo) -> Periodos:
    if as_of.tzinfo is None:
        raise ValueError("Dashboard reference time must include a timezone.")
    hoy = as_of.astimezone(zona).date()
    desde = inicio_de(vista, hoy)
    return Periodos(desde, hoy, un_anio_antes(desde), un_anio_antes(hoy), zona)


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


_Totales = dict[str, float]
_CAMPOS = ("servicios", "horas", "respondidas", "horas_respuesta", "aceptadas")
_METRICAS: tuple[
    tuple[
        Literal["SERVICIOS", "HORAS", "TIEMPO_RESPUESTA", "TASA_ACEPTACION"],
        str,
        str,
        Callable[[_Totales], float],
        bool,
    ],
    ...,
] = (
    ("SERVICIOS", "Servicios completados", "", lambda t: t["servicios"], False),
    ("HORAS", "Horas de asesoría", "h", lambda t: _round_one(t["horas"]), False),
    (
        "TIEMPO_RESPUESTA",
        "Tiempo medio de respuesta",
        "h",
        lambda t: _round_one(t["horas_respuesta"] / t["respondidas"]) if t["respondidas"] else 0,
        True,
    ),
    (
        "TASA_ACEPTACION",
        "Tasa de aceptación",
        "%",
        lambda t: _round_one(t["aceptadas"] / t["respondidas"] * 100) if t["respondidas"] else 0,
        False,
    ),
)


def _make_metrics(
    citas: list[dict[str, Any]],
    respuestas: list[dict[str, Any]],
    vista: Vista,
    *,
    comparable: bool,
) -> list[CollaboratorDashboardMetric]:
    """Rates come from the totals of the window, never from averaging months or weeks."""
    totales: dict[str, _Totales] = {
        lado: dict.fromkeys(_CAMPOS, 0.0) for lado in ("ACTUAL", "ANTERIOR")
    }
    tramos: dict[str | int, _Totales] = {}
    con_citas: set[str | int] = set()
    con_respuestas: set[str | int] = set()
    for filas, presentes in ((citas, con_citas), (respuestas, con_respuestas)):
        for fila in filas:
            tramo = int(fila["semana"]) if vista == "MES" else str(fila["mes"])
            destinos = [totales[fila["lado"]]]
            if fila["lado"] == "ACTUAL":
                destinos.append(tramos.setdefault(tramo, dict.fromkeys(_CAMPOS, 0.0)))
                presentes.add(tramo)
            for destino in destinos:
                for campo in _CAMPOS:
                    destino[campo] += _number(fila.get(campo))

    metricas = []
    for clave, titulo, unidad, calcular, menor_es_mejor in _METRICAS:
        presentes = con_citas if clave in ("SERVICIOS", "HORAS") else con_respuestas
        actual = calcular(totales["ACTUAL"])
        anterior = calcular(totales["ANTERIOR"]) if comparable else None
        metricas.append(
            CollaboratorDashboardMetric(
                clave=clave,
                titulo=titulo,
                unidad=unidad,
                serie=[
                    CollaboratorDashboardSeriesPoint(
                        semana=tramo if isinstance(tramo, int) else None,
                        mes=tramo if isinstance(tramo, str) else None,
                        valor=calcular(tramos[tramo]),
                    )
                    for tramo in sorted(presentes, key=str)
                ],
                total_actual=actual,
                total_anterior=anterior,
                variacion=_variation(actual, anterior) if anterior is not None else None,
                menor_es_mejor=menor_es_mejor,
            )
        )
    return metricas


async def get_own_collaborator_dashboard(
    session: AsyncSession, user_id: UUID, vista: Vista = "MES"
) -> CollaboratorDashboardResponse:
    profile = await _require_own_profile(session, user_id)
    timezone = ZoneInfo(profile["zona_horaria"])
    periodos = _periodos(vista, _dashboard_now(timezone), timezone)
    row = (
        (
            await session.execute(
                _DASHBOARD_AGGREGATE,
                {
                    "collaborator_id": profile["id"],
                    "timezone": timezone.key,
                    **periodos.parametros(),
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
    alta = row["colaborador_desde"].astimezone(timezone).date()
    comparable = alta <= periodos.anterior_desde
    return CollaboratorDashboardResponse(
        vista=vista,
        desde=periodos.desde,
        hasta=periodos.hasta,
        anterior_desde=periodos.anterior_desde,
        anterior_hasta=periodos.anterior_hasta,
        comparable=comparable,
        solicitudes_pendientes=int(row["solicitudes_pendientes"]),
        citas_este_mes=int(row["citas_este_mes"]),
        servicios_completados=int(row["servicios_completados"]),
        calificacion_promedio=rating,
        cantidad_resenas=int(row["cantidad_resenas"]),
        metricas=_make_metrics(row["citas"], row["respuestas"], vista, comparable=comparable),
        solicitud_reciente=recent_request,
    )
