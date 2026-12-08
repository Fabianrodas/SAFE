"""Comunicaciones de Administración: borrador → publicada → archivada.

Al publicar, cada destinatario recibe el comunicado en su bandeja (y por correo según sus
preferencias): Empresa en su bandeja por usuario y Colaborador como «Novedades»
(`PRODUCT_UPDATES`). La transición está protegida por estado, así que publicar dos veces falla
en vez de duplicar avisos.
"""

from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError
from app.modules.admin.communication_schemas import AdminCommunicationWrite
from app.modules.collaborators.notification_schemas import CollaboratorNotificationCategory
from app.modules.collaborators.notifications import create_collaborator_notification
from app.modules.notifications.events import create_company_notification

_TABLE = "comunicado"
_COLUMNS = (
    "comunicado_id AS id,titulo,mensaje,tipo,audiencia,estado,destinatarios,published_at,"
    "archived_at,created_at,updated_at"
)
_COMPANY_USERS = text(
    "SELECT DISTINCT company.usuario_id FROM public.empresa company "
    "JOIN public.usuario account ON account.usuario_id=company.usuario_id "
    "WHERE company.estado='ACTIVA' AND account.estado='ACTIVO' AND account.deleted_at IS NULL"
)
_COLLABORATORS = text(
    "SELECT collaborator.colaborador_id FROM public.colaborador collaborator "
    "JOIN public.usuario account ON account.usuario_id=collaborator.usuario_id "
    "WHERE account.estado='ACTIVO' AND account.deleted_at IS NULL"
)
_INBOX = "/app/notificaciones"


async def _row(session: AsyncSession, communication_id: UUID) -> dict[str, Any]:
    row = (
        (
            await session.execute(
                text(f"SELECT {_COLUMNS} FROM public.comunicado WHERE comunicado_id=:id"),  # noqa: S608 - fixed column list
                {"id": communication_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("COMMUNICATION_NOT_FOUND", "No encontramos esa comunicación.")
    return dict(row)


def _audit(row: dict[str, Any]) -> dict[str, Any]:
    return {key: (str(value) if value is not None else None) for key, value in row.items()}


async def list_admin_communications(session: AsyncSession) -> list[dict[str, Any]]:
    rows = await session.execute(
        text(f"SELECT {_COLUMNS} FROM public.comunicado ORDER BY updated_at DESC LIMIT 500")  # noqa: S608 - fixed column list
    )
    return [dict(row) for row in rows.mappings()]


async def create_admin_communication(
    session: AsyncSession, payload: AdminCommunicationWrite, *, actor_id: UUID
) -> dict[str, Any]:
    communication_id: UUID = await session.scalar(
        text(
            "INSERT INTO public.comunicado (titulo,mensaje,tipo,audiencia,created_by,updated_by) "
            "VALUES (:titulo,:mensaje,:tipo,:audiencia,:actor,:actor) RETURNING comunicado_id"
        ),
        {**payload.model_dump(), "actor": actor_id},
    )
    row = await _row(session, communication_id)
    await record_change(
        session,
        table=_TABLE,
        record_id=communication_id,
        action="INSERT",
        after=_audit(row),
        actor_id=actor_id,
    )
    return row


async def update_admin_communication(
    session: AsyncSession,
    communication_id: UUID,
    payload: AdminCommunicationWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    before = await _row(session, communication_id)
    changed = await session.scalar(
        text(
            "UPDATE public.comunicado SET titulo=:titulo,mensaje=:mensaje,tipo=:tipo,"
            "audiencia=:audiencia,updated_by=:actor,updated_at=now() "
            "WHERE comunicado_id=:id AND estado='BORRADOR' RETURNING comunicado_id"
        ),
        {**payload.model_dump(), "actor": actor_id, "id": communication_id},
    )
    if changed is None:
        raise ConflictError(
            "COMMUNICATION_NOT_EDITABLE", "Solo se puede editar una comunicación en borrador."
        )
    row = await _row(session, communication_id)
    await record_change(
        session,
        table=_TABLE,
        record_id=communication_id,
        action="UPDATE",
        before=_audit(before),
        after=_audit(row),
        actor_id=actor_id,
    )
    return row


async def _deliver(session: AsyncSession, row: dict[str, Any]) -> int:
    # ponytail: un aviso por destinatario en la transacción de publicación; con decenas de miles
    # de cuentas convendría encolar el reparto en la outbox por lotes.
    delivered = 0
    if row["audiencia"] in ("EMPRESAS", "TODOS"):
        for user_id in (await session.execute(_COMPANY_USERS)).scalars().all():
            notice = await create_company_notification(
                session,
                company_id=None,
                user_id=user_id,
                dedupe_key=f"communication:{row['id']}:{user_id}",
                tipo="COMUNICADO",
                title=row["titulo"],
                message=row["mensaje"],
                destination=_INBOX,
                preference=None,
            )
            delivered += notice is not None
    if row["audiencia"] in ("PROFESIONALES", "TODOS"):
        for collaborator_id in (await session.execute(_COLLABORATORS)).scalars().all():
            await create_collaborator_notification(
                session,
                collaborator_id=collaborator_id,
                category=CollaboratorNotificationCategory.PRODUCT_UPDATES,
                title=row["titulo"],
                message=row["mensaje"],
                priority="NORMAL",
                destination=_INBOX,
            )
            delivered += 1
    return delivered


async def change_admin_communication_state(
    session: AsyncSession, communication_id: UUID, *, target: str, actor_id: UUID
) -> dict[str, Any]:
    """Publica un borrador (y lo reparte) o archiva una publicada."""
    before = await _row(session, communication_id)
    source, stamp = (
        ("BORRADOR", "published_at") if target == "PUBLICADA" else ("PUBLICADA", "archived_at")
    )
    changed = await session.scalar(
        text(
            f"UPDATE public.comunicado SET estado=:target,{stamp}=now(),updated_by=:actor,"  # noqa: S608 - stamp is one of two fixed columns
            "updated_at=now() WHERE comunicado_id=:id AND estado=:source RETURNING comunicado_id"
        ),
        {"target": target, "source": source, "actor": actor_id, "id": communication_id},
    )
    if changed is None:
        raise ConflictError(
            "COMMUNICATION_STATE_CONFLICT",
            "La comunicación ya cambió de estado. Actualiza la lista e inténtalo de nuevo.",
        )
    if target == "PUBLICADA":
        # Se reparte la fila ya bloqueada por el UPDATE, no la lectura previa: si otro
        # administrador editó el borrador entre medio, se envía su versión final.
        delivered = await _deliver(session, await _row(session, communication_id))
        await session.execute(
            text("UPDATE public.comunicado SET destinatarios=:n WHERE comunicado_id=:id"),
            {"n": delivered, "id": communication_id},
        )
    row = await _row(session, communication_id)
    await record_change(
        session,
        table=_TABLE,
        record_id=communication_id,
        action="UPDATE",
        before=_audit(before),
        after=_audit(row),
        actor_id=actor_id,
    )
    return row
