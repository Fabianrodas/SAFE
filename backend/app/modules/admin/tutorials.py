"""Transactional Admin management of the existing video tutorial catalog."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any
from urllib.parse import urlsplit, urlunsplit
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import NotFoundError, UnprocessableError
from app.modules.admin.tutorial_schemas import AdminTutorialWrite

_TUTORIAL_TABLE = "video_tutorial"
_TUTORIAL_SELECT = text(
    "SELECT tutorial.*, tutorial.audiencia::text AS audiencia, "
    "module.codigo AS modulo_codigo, module.nombre AS modulo_nombre "
    "FROM public.video_tutorial tutorial "
    "LEFT JOIN public.modulo module USING (modulo_id) "
    "WHERE tutorial.video_tutorial_id=:id"
)
_TUTORIAL_SELECT_FOR_UPDATE = text(
    "SELECT tutorial.*, tutorial.audiencia::text AS audiencia, "
    "module.codigo AS modulo_codigo, module.nombre AS modulo_nombre "
    "FROM public.video_tutorial tutorial "
    "LEFT JOIN public.modulo module USING (modulo_id) "
    "WHERE tutorial.video_tutorial_id=:id FOR UPDATE OF tutorial"
)


def _json_value(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    return value


def _serialize_tutorial(row: RowMapping) -> dict[str, Any]:
    return {
        "id": str(row["video_tutorial_id"]),
        "modulo": row["modulo_codigo"],
        "modulo_nombre": row["modulo_nombre"],
        "titulo": row["titulo"],
        "descripcion": row["descripcion"] or "",
        "categoria": row["categoria"],
        "audiencia": row["audiencia"],
        "url_video": row["url_video"],
        "url_miniatura": row["url_miniatura"],
        "duracion_segundos": row["duracion_segundos"],
        "estado": row["estado"],
        "orden_visualizacion": row["orden_visualizacion"],
        "created_at": row["created_at"].isoformat(),
        "updated_at": row["updated_at"].isoformat(),
        "published_at": row["published_at"].isoformat() if row["published_at"] else None,
        "created_by": str(row["created_by"]) if row["created_by"] else None,
        "updated_by": str(row["updated_by"]) if row["updated_by"] else None,
    }


def _audit_snapshot(values: Any) -> Any:
    """Hide URL query and fragment values from durable and returned audit data."""
    if not isinstance(values, dict):
        return values

    sanitized = dict(values)
    for field in ("url_video", "url_miniatura"):
        value = sanitized.get(field)
        if not isinstance(value, str):
            continue
        try:
            parts = urlsplit(value)
        except ValueError:
            sanitized[field] = "***"
            continue
        sanitized[field] = urlunsplit(
            parts._replace(
                query="***" if parts.query else "",
                fragment="***" if parts.fragment else "",
            )
        )
    return sanitized


async def _tutorial_row(
    session: AsyncSession, tutorial_id: UUID, *, lock: bool = False
) -> RowMapping | None:
    result = await session.execute(
        _TUTORIAL_SELECT_FOR_UPDATE if lock else _TUTORIAL_SELECT,
        {"id": tutorial_id},
    )
    return result.mappings().one_or_none()


async def _module_id(session: AsyncSession, code: str) -> UUID:
    module_id = await session.scalar(
        text("SELECT modulo_id FROM public.modulo WHERE codigo=:code AND activo"),
        {"code": code},
    )
    if module_id is None:
        raise UnprocessableError(
            "ADMIN_TUTORIAL_MODULE_INVALID", "Selecciona un módulo activo del catálogo."
        )
    return UUID(str(module_id))


async def list_admin_tutorial_catalog(session: AsyncSession) -> dict[str, Any]:
    module_rows = (
        await session.execute(
            text(
                "SELECT codigo,nombre,descripcion,activo FROM public.modulo "
                "WHERE activo ORDER BY nombre,codigo LIMIT 500"
            )
        )
    ).mappings()
    tutorial_rows = (
        await session.execute(
            text(
                "SELECT tutorial.*, tutorial.audiencia::text AS audiencia, "
                "module.codigo AS modulo_codigo, module.nombre AS modulo_nombre "
                "FROM public.video_tutorial tutorial "
                "LEFT JOIN public.modulo module USING (modulo_id) "
                "ORDER BY tutorial.orden_visualizacion,tutorial.titulo,"
                "tutorial.video_tutorial_id LIMIT 2000"
            )
        )
    ).mappings()
    audit_rows = (
        await session.execute(
            text(
                "SELECT auditoria_cambio_id AS id,usuario_id,registro_id,accion,"
                "valores_anteriores,valores_nuevos,created_at FROM public.auditoria_cambio "
                "WHERE tabla_afectada=:table ORDER BY created_at DESC LIMIT 200"
            ),
            {"table": _TUTORIAL_TABLE},
        )
    ).mappings()
    audits: list[dict[str, Any]] = []
    for row in audit_rows:
        audit = _json_value(dict(row))
        audit["id"] = str(row["id"])
        audit["usuario_id"] = str(row["usuario_id"]) if row["usuario_id"] else None
        audit["registro_id"] = str(row["registro_id"])
        audit["valores_anteriores"] = _audit_snapshot(audit["valores_anteriores"])
        audit["valores_nuevos"] = _audit_snapshot(audit["valores_nuevos"])
        audits.append(audit)

    return {
        "modules": [dict(row) for row in module_rows],
        "tutorials": [_serialize_tutorial(row) for row in tutorial_rows],
        "audits": audits,
    }


async def get_admin_tutorial(session: AsyncSession, tutorial_id: UUID) -> dict[str, Any]:
    row = await _tutorial_row(session, tutorial_id)
    if row is None:
        raise NotFoundError("ADMIN_TUTORIAL_NOT_FOUND", "No encontramos el tutorial solicitado.")
    return _serialize_tutorial(row)


async def create_admin_tutorial(
    session: AsyncSession, payload: AdminTutorialWrite, *, actor_id: UUID
) -> dict[str, Any]:
    values = payload.model_dump()
    module_id = await _module_id(session, values["modulo"])
    tutorial_id = uuid4()
    await session.execute(
        text(
            "INSERT INTO public.video_tutorial (video_tutorial_id,modulo_id,titulo,descripcion,"
            "categoria,audiencia,url_video,url_miniatura,duracion_segundos,estado,"
            "orden_visualizacion,published_at,created_by,updated_by) VALUES "
            "(:id,:module_id,:title,:description,:category,CAST(:audience AS "
            "public.audiencia_tutorial_enum),:video,:thumbnail,:duration,:state,:order,"
            "CASE WHEN :publish THEN now() ELSE NULL END,:actor,:actor)"
        ),
        {
            "id": tutorial_id,
            "module_id": module_id,
            "title": values["titulo"],
            "description": values["descripcion"],
            "category": values["categoria"],
            "audience": values["audiencia"],
            "video": values["url_video"],
            "thumbnail": values["url_miniatura"],
            "duration": values["duracion_segundos"],
            "state": values["estado"],
            "publish": values["estado"] == "PUBLICADO",
            "order": values["orden_visualizacion"],
            "actor": actor_id,
        },
    )
    row = await _tutorial_row(session, tutorial_id)
    if row is None:
        raise RuntimeError("Created tutorial disappeared before it could be audited")
    serialized = _serialize_tutorial(row)
    await record_change(
        session,
        table=_TUTORIAL_TABLE,
        record_id=tutorial_id,
        action="INSERT",
        after=_audit_snapshot(serialized),
        actor_id=actor_id,
    )
    return serialized


async def update_admin_tutorial(
    session: AsyncSession,
    tutorial_id: UUID,
    payload: AdminTutorialWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    current = await _tutorial_row(session, tutorial_id, lock=True)
    if current is None:
        raise NotFoundError("ADMIN_TUTORIAL_NOT_FOUND", "No encontramos el tutorial solicitado.")
    values = payload.model_dump()
    module_id = await _module_id(session, values["modulo"])
    before = _serialize_tutorial(current)
    await session.execute(
        text(
            "UPDATE public.video_tutorial SET modulo_id=:module_id,titulo=:title,"
            "descripcion=:description,categoria=:category,audiencia=CAST(:audience AS "
            "public.audiencia_tutorial_enum),url_video=:video,url_miniatura=:thumbnail,"
            "duracion_segundos=:duration,estado=:state,orden_visualizacion=:order,"
            "published_at=CASE WHEN :publish THEN "
            "COALESCE(published_at,now()) ELSE published_at END,updated_by=:actor "
            "WHERE video_tutorial_id=:id"
        ),
        {
            "id": tutorial_id,
            "module_id": module_id,
            "title": values["titulo"],
            "description": values["descripcion"],
            "category": values["categoria"],
            "audience": values["audiencia"],
            "video": values["url_video"],
            "thumbnail": values["url_miniatura"],
            "duration": values["duracion_segundos"],
            "state": values["estado"],
            "publish": values["estado"] == "PUBLICADO",
            "order": values["orden_visualizacion"],
            "actor": actor_id,
        },
    )
    updated = await _tutorial_row(session, tutorial_id)
    if updated is None:
        raise RuntimeError("Updated tutorial disappeared before it could be audited")
    serialized = _serialize_tutorial(updated)
    await record_change(
        session,
        table=_TUTORIAL_TABLE,
        record_id=tutorial_id,
        action="UPDATE",
        before=_audit_snapshot(before),
        after=_audit_snapshot(serialized),
        actor_id=actor_id,
    )
    return serialized


async def delete_admin_tutorial(
    session: AsyncSession, tutorial_id: UUID, *, actor_id: UUID
) -> None:
    current = await _tutorial_row(session, tutorial_id, lock=True)
    if current is None:
        raise NotFoundError("ADMIN_TUTORIAL_NOT_FOUND", "No encontramos el tutorial solicitado.")
    await session.execute(
        text("DELETE FROM public.video_tutorial WHERE video_tutorial_id=:id"),
        {"id": tutorial_id},
    )
    await record_change(
        session,
        table=_TUTORIAL_TABLE,
        record_id=tutorial_id,
        action="DELETE",
        before=_audit_snapshot(_serialize_tutorial(current)),
        actor_id=actor_id,
    )
