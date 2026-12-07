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
from app.core.cursor import decode_cursor, encode_cursor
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
_OPERATIONS_FILTERS = {
    "incidents": {
        "id": "incidencia_id",
        "select": (
            "incidencia_id,codigo,codigo_error,titulo,descripcion,modulo,estado,created_at,"
            "updated_at,resolved_at,log_id"
        ),
        "from": "public.incidencia",
        "status": "estado",
        "secondary": "modulo",
        "search": "concat_ws(' ',codigo,codigo_error,titulo,modulo)",
        "status_options": "SELECT DISTINCT estado FROM public.incidencia ORDER BY estado",
        "secondary_options": "SELECT DISTINCT modulo FROM public.incidencia ORDER BY modulo",
    },
    "logs": {
        "id": "log_id",
        "select": (
            "log_id,usuario_id,correo_usuario,host(direccion_ip) AS direccion_ip,accion,modulo,"
            "created_at"
        ),
        "from": "public.log_sistema",
        "status": "accion",
        "secondary": "modulo",
        "search": "concat_ws(' ',correo_usuario,host(direccion_ip),accion,modulo)",
        "status_options": "SELECT DISTINCT accion FROM public.log_sistema ORDER BY accion",
        "secondary_options": "SELECT DISTINCT modulo FROM public.log_sistema ORDER BY modulo",
    },
    "audits": {
        "id": "auditoria_cambio_id",
        "select": (
            "auditoria_cambio_id,usuario_id,tabla_afectada,registro_id,accion,"
            "valores_anteriores,valores_nuevos,created_at"
        ),
        "from": "public.auditoria_cambio",
        "status": "accion",
        "secondary": "tabla_afectada",
        "search": "concat_ws(' ',tabla_afectada,registro_id::text,accion)",
        "status_options": "SELECT DISTINCT accion FROM public.auditoria_cambio ORDER BY accion",
        "secondary_options": (
            "SELECT DISTINCT tabla_afectada FROM public.auditoria_cambio ORDER BY tabla_afectada"
        ),
    },
}
_INCIDENT_STATE_COUNTS = text(
    "SELECT count(*) FILTER (WHERE estado='ABIERTA') AS open,"
    "count(*) FILTER (WHERE estado='REVISADA') AS reviewed,"
    "count(*) FILTER (WHERE estado='RESUELTA') AS resolved FROM public.incidencia"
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


# Datos de contacto e identificación personal: la auditoría conserva que el campo
# cambió, pero el detalle y la exportación de Administración no muestran el valor.
_PERSONAL_DATA_KEYS = frozenset(
    {
        "telefono",
        "celular",
        "movil",
        "correo",
        "email",
        "cedula",
        "identificacion",
        "numero_identificacion",
        "direccion",
        "fecha_nacimiento",
    }
)
PERSONAL_DATA_PLACEHOLDER = "[dato personal]"


def _hide_personal_data(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: (
                PERSONAL_DATA_PLACEHOLDER
                if str(key).lower() in _PERSONAL_DATA_KEYS and item not in (None, "")
                else _hide_personal_data(item)
            )
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_hide_personal_data(item) for item in value]
    return value


def _safe_audit_value(value: Any) -> Any:
    return _hide_personal_data(_json_value(redact(value))) if value is not None else None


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


async def _operation_totals(session: AsyncSession) -> dict[str, Any]:
    incident_states = (await session.execute(_INCIDENT_STATE_COUNTS)).mappings().one()
    totals = {}
    for name, config in _OPERATIONS_FILTERS.items():
        # SQL fragments come only from the fixed _OPERATIONS_FILTERS whitelist.
        total = await session.scalar(  # noqa: S608
            text(f"SELECT count(*) FROM {config['from']}")  # noqa: S608
        )
        totals[name] = int(total or 0)
    return {
        **totals,
        "incident_states": {
            "ABIERTA": int(incident_states["open"] or 0),
            "REVISADA": int(incident_states["reviewed"] or 0),
            "RESUELTA": int(incident_states["resolved"] or 0),
        },
    }


async def _filter_options(session: AsyncSession) -> dict[str, Any]:
    options: dict[str, Any] = {}
    for name, config in _OPERATIONS_FILTERS.items():
        status = (await session.execute(text(config["status_options"]))).scalars().all()
        secondary = (await session.execute(text(config["secondary_options"]))).scalars().all()
        options[name] = {
            "status": [str(value) for value in status],
            "secondary": [str(value) for value in secondary],
        }
    return options


def _serialize_operation(name: str, row: RowMapping) -> dict[str, Any]:
    if name == "incidents":
        return _serialize_incident(row)
    if name == "logs":
        return {
            "id": str(row["log_id"]),
            "usuario_id": str(row["usuario_id"]) if row["usuario_id"] else None,
            "correo_usuario": row["correo_usuario"] or "Cuenta no identificada",
            "direccion_ip": row["direccion_ip"] or "No disponible",
            "accion": row["accion"],
            "modulo": row["modulo"],
            "created_at": row["created_at"].isoformat(),
        }
    return {
        "id": str(row["auditoria_cambio_id"]),
        "usuario_id": str(row["usuario_id"]) if row["usuario_id"] else None,
        "tabla_afectada": row["tabla_afectada"],
        "registro_id": str(row["registro_id"]),
        "accion": row["accion"],
        "valores_anteriores": _safe_audit_value(row["valores_anteriores"]),
        "valores_nuevos": _safe_audit_value(row["valores_nuevos"]),
        "created_at": row["created_at"].isoformat(),
    }


async def list_admin_operations(
    session: AsyncSession,
    *,
    offset: int = 0,
    tab: str | None = None,
    query: str | None = None,
    status: str | None = None,
    secondary: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = _PAGE_SIZE,
    cursor: str | None = None,
) -> dict[str, Any]:
    """Return stable newest-first pages, optionally filtering the complete server-side history."""
    if tab is not None and tab not in _OPERATIONS_FILTERS:
        raise ValueError("tab must be incidents, logs, or audits")
    totals = await _operation_totals(session)
    options = await _filter_options(session)

    if tab is not None:
        config = _OPERATIONS_FILTERS[tab]
        where = (
            f"WHERE (CAST(:query AS text) IS NULL OR "
            f"strpos(lower({config['search']}),lower(CAST(:query AS text)))>0) "
            f"AND (CAST(:status AS text) IS NULL OR "
            f"{config['status']}=CAST(:status AS text)) "
            f"AND (CAST(:secondary AS text) IS NULL OR "
            f"{config['secondary']}=CAST(:secondary AS text)) "
            "AND (CAST(:date_from AS date) IS NULL OR created_at >= "
            "(CAST(:date_from AS date)::timestamp AT TIME ZONE 'America/Guayaquil')) "
            "AND (CAST(:date_to AS date) IS NULL OR created_at < "
            "((CAST(:date_to AS date)+1)::timestamp AT TIME ZONE 'America/Guayaquil'))"
        )
        cursor_at, cursor_id = decode_cursor(cursor) if cursor else (None, None)
        # El cursor continúa después de la última fila vista aunque la lista cambie entre
        # páginas; el offset solo se conserva para clientes anteriores sin cursor.
        page_where = (
            f"{where} AND (CAST(:cursor_at AS timestamptz) IS NULL OR "
            f"(created_at,{config['id']})<(CAST(:cursor_at AS timestamptz),"
            "CAST(:cursor_id AS uuid)))"
        )
        params: dict[str, Any] = {
            "query": query.strip() if query and query.strip() else None,
            "status": status,
            "secondary": secondary,
            "date_from": date_from,
            "date_to": date_to,
        }
        total = await session.scalar(
            # Table and column names come only from the fixed _OPERATIONS_FILTERS whitelist.
            text(f"SELECT count(*) FROM {config['from']} {where}"),  # noqa: S608
            params,
        )
        raw_rows = (
            (
                await session.execute(
                    text(
                        f"SELECT {config['select']} FROM {config['from']} {page_where} "  # noqa: S608
                        f"ORDER BY created_at DESC,{config['id']} DESC LIMIT :limit OFFSET :offset"  # noqa: S608
                    ),
                    {
                        **params,
                        "limit": limit + 1,
                        "offset": 0 if cursor else offset,
                        "cursor_at": cursor_at,
                        "cursor_id": cursor_id,
                    },
                )
            )
            .mappings()
            .all()
        )
        page = raw_rows[:limit]
        items = [_serialize_operation(tab, row) for row in page]
        next_cursor = (
            encode_cursor(page[-1]["created_at"], page[-1][config["id"]])
            if len(raw_rows) > limit
            else None
        )
        return {
            "incidents": items if tab == "incidents" else [],
            "logs": items if tab == "logs" else [],
            "audits": items if tab == "audits" else [],
            "has_more": {
                name: name == tab and len(raw_rows) > limit for name in _OPERATIONS_FILTERS
            },
            "totals": totals,
            "total": int(total or 0),
            "filter_options": options,
            "next_cursor": next_cursor,
        }

    """Legacy unfiltered combined page, retained for existing internal consumers."""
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
        "totals": totals,
        "total": None,
        "filter_options": options,
        "next_cursor": None,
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
