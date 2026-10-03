"""Read-only operational history and derived security alerts for Admin."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import NotFoundError
from app.core.redaction import redact, redact_text

_PAGE_SIZE = 100
_INCIDENT_SELECT = text(
    "SELECT incidencia_id,codigo,codigo_error,titulo,descripcion,modulo,estado,created_at,"
    "updated_at,resolved_at,log_id FROM public.incidencia "
    "ORDER BY created_at DESC,incidencia_id DESC LIMIT :limit OFFSET :offset"
)
_LOG_SELECT = text(
    "SELECT log_id,usuario_id,correo_usuario,host(direccion_ip) AS direccion_ip,accion,modulo,"
    "created_at FROM public.log_sistema "
    "ORDER BY created_at DESC,log_id DESC LIMIT :limit OFFSET :offset"
)
_AUDIT_SELECT = text(
    "SELECT auditoria_cambio_id,usuario_id,tabla_afectada,registro_id,accion,"
    "valores_anteriores,valores_nuevos,created_at FROM public.auditoria_cambio "
    "ORDER BY created_at DESC,auditoria_cambio_id DESC LIMIT :limit OFFSET :offset"
)
_INCIDENT_FOR_UPDATE = text(
    "SELECT incidencia_id,codigo,codigo_error,titulo,descripcion,modulo,estado,created_at,"
    "updated_at,resolved_at,log_id FROM public.incidencia "
    "WHERE incidencia_id=:id FOR UPDATE"
)
_RESOLVE_INCIDENT = text(
    "UPDATE public.incidencia SET estado='RESUELTA',resolved_at=now() "
    "WHERE incidencia_id=:id RETURNING incidencia_id,codigo,codigo_error,titulo,descripcion,"
    "modulo,estado,created_at,updated_at,resolved_at,log_id"
)
_SECURITY_ALERTS = text(
    """
    WITH recent_login_events AS (
        SELECT log_id,direccion_ip,accion,created_at,
               sum(CASE WHEN accion='AUTH_LOGIN_SUCCESS' THEN 1 ELSE 0 END) OVER (
                   PARTITION BY direccion_ip ORDER BY created_at,log_id
                   ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
               ) AS success_group
        FROM public.log_sistema
        WHERE modulo='identity'
          AND accion IN ('AUTH_LOGIN_SUCCESS','AUTH_LOGIN_FAILURE')
          AND direccion_ip IS NOT NULL
          AND created_at >= now() - interval '10 minutes'
    ), failure_streaks AS (
        SELECT direccion_ip,success_group,
               count(*) FILTER (WHERE accion='AUTH_LOGIN_FAILURE') AS attempts,
               (array_agg(log_id ORDER BY created_at,log_id)
                   FILTER (WHERE accion='AUTH_LOGIN_FAILURE'))[1] AS first_failure_id,
               (array_agg(created_at ORDER BY created_at,log_id)
                   FILTER (WHERE accion='AUTH_LOGIN_FAILURE'))[3] AS threshold_at,
               min(created_at) FILTER (WHERE accion='AUTH_LOGIN_FAILURE') AS first_failure_at,
               max(created_at) FILTER (WHERE accion='AUTH_LOGIN_FAILURE') AS last_failure_at
        FROM recent_login_events
        GROUP BY direccion_ip,success_group
        HAVING count(*) FILTER (WHERE accion='AUTH_LOGIN_FAILURE') >= 3
           AND max(created_at) FILTER (WHERE accion='AUTH_LOGIN_FAILURE')
               - min(created_at) FILTER (WHERE accion='AUTH_LOGIN_FAILURE')
               <= interval '10 minutes'
    )
    SELECT first_failure_id AS id,host(direccion_ip) AS direccion_ip,attempts,threshold_at,
           last_failure_at
    FROM failure_streaks
    WHERE last_failure_at >= now() - interval '10 minutes'
    ORDER BY threshold_at DESC,first_failure_id DESC
    LIMIT 100
    """
)


def _json_value(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, (Decimal, UUID, Enum)):
        return str(value.value if isinstance(value, Enum) else value)
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    if isinstance(value, str):
        return redact_text(value)
    return value


def _safe_audit_value(value: Any) -> Any:
    return _json_value(redact(value)) if value is not None else None


def _serialize_incident(row: RowMapping) -> dict[str, Any]:
    return {
        "id": str(row["incidencia_id"]),
        "codigo": row["codigo"],
        "codigo_error": row["codigo_error"],
        "titulo": redact_text(row["titulo"]),
        "descripcion": redact_text(row["descripcion"]),
        "modulo": row["modulo"],
        "estado": row["estado"],
        "created_at": row["created_at"].isoformat(),
        "updated_at": row["updated_at"].isoformat(),
        "resolved_at": row["resolved_at"].isoformat() if row["resolved_at"] else None,
        "log_id": str(row["log_id"]) if row["log_id"] else None,
    }


async def list_admin_operations(session: AsyncSession, *, offset: int = 0) -> dict[str, Any]:
    """Return independently capped, newest-first pages of persisted evidence."""
    params = {"limit": _PAGE_SIZE + 1, "offset": offset}
    raw_incidents = (await session.execute(_INCIDENT_SELECT, params)).mappings().all()
    raw_logs = (await session.execute(_LOG_SELECT, params)).mappings().all()
    raw_audits = (await session.execute(_AUDIT_SELECT, params)).mappings().all()

    incidents = raw_incidents[:_PAGE_SIZE]
    logs = raw_logs[:_PAGE_SIZE]
    audits = raw_audits[:_PAGE_SIZE]
    serialized_audits: list[dict[str, Any]] = []
    for row in audits:
        serialized_audits.append(
            {
                "id": str(row["auditoria_cambio_id"]),
                "usuario_id": str(row["usuario_id"]) if row["usuario_id"] else None,
                "tabla_afectada": row["tabla_afectada"],
                "registro_id": str(row["registro_id"]),
                "accion": row["accion"],
                "valores_anteriores": _safe_audit_value(row["valores_anteriores"]),
                "valores_nuevos": _safe_audit_value(row["valores_nuevos"]),
                "created_at": row["created_at"].isoformat(),
            }
        )

    return {
        "incidents": [_serialize_incident(row) for row in incidents],
        "logs": [
            {
                "id": str(row["log_id"]),
                "usuario_id": str(row["usuario_id"]) if row["usuario_id"] else None,
                "correo_usuario": row["correo_usuario"] or "Cuenta no identificada",
                "direccion_ip": row["direccion_ip"] or "No disponible",
                "accion": row["accion"],
                "modulo": row["modulo"],
                "created_at": row["created_at"].isoformat(),
            }
            for row in logs
        ],
        "audits": serialized_audits,
        "has_more": {
            "incidents": len(raw_incidents) > _PAGE_SIZE,
            "logs": len(raw_logs) > _PAGE_SIZE,
            "audits": len(raw_audits) > _PAGE_SIZE,
        },
    }


async def list_admin_security_alerts(session: AsyncSession) -> dict[str, Any]:
    """Derive short-lived alerts from consecutive, persisted authentication failures.

    Account identifiers and geolocation are intentionally not inferred. The
    alert exists only while a qualifying failure streak is inside the window.
    """
    rows = (await session.execute(_SECURITY_ALERTS)).mappings().all()
    return {
        "ventana_minutos": 10,
        "umbral_intentos": 3,
        "items": [
            {
                "id": str(row["id"]),
                "tipo": "AUTENTICACION",
                "titulo": "Intentos de acceso consecutivos",
                "descripcion": (
                    f"Se registraron {row['attempts']} intentos fallidos consecutivos desde "
                    "una misma direccion IP dentro de 10 minutos. No se identifica una cuenta."
                ),
                "gravedad": "ALTA" if row["attempts"] >= 10 else "MEDIA",
                "estado": "ABIERTA",
                "cuenta": "No identificada",
                "direccion_ip": row["direccion_ip"],
                "ubicacion": "No disponible",
                "created_at": row["threshold_at"].isoformat(),
                "last_seen_at": row["last_failure_at"].isoformat(),
                "intentos": row["attempts"],
            }
            for row in rows
        ],
    }


async def resolve_admin_incident(
    session: AsyncSession, incident_id: UUID, *, actor_id: UUID
) -> dict[str, Any]:
    result = await session.execute(_INCIDENT_FOR_UPDATE, {"id": incident_id})
    current = result.mappings().one_or_none()
    if current is None:
        raise NotFoundError("ADMIN_INCIDENT_NOT_FOUND", "No encontramos la incidencia solicitada.")
    before = _serialize_incident(current)
    if current["estado"] == "RESUELTA":
        return before

    updated_result = await session.execute(_RESOLVE_INCIDENT, {"id": incident_id})
    updated = updated_result.mappings().one()
    after = _serialize_incident(updated)
    await record_change(
        session,
        table="incidencia",
        record_id=incident_id,
        action="UPDATE",
        before=before,
        after=after,
        actor_id=actor_id,
    )
    return after
