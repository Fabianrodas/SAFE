"""Avisos de Administración: postulaciones e incidencias llegan a cada admin activo una vez."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.events import AdminEvent, notify_admins
from app.modules.notifications.service import list_notifications


async def _admin(session: AsyncSession, *, estado: str = "ACTIVO") -> UUID:
    user_id: UUID = await session.scalar(
        text(
            "INSERT INTO public.usuario (rol_id,nombres,apellidos,correo,password_hash,"
            "correo_verificado,estado) "
            "SELECT rol_id,'Ada','Admin',:email,'x',true,:estado FROM public.rol "
            "WHERE codigo='ADMIN' RETURNING usuario_id"
        ),
        {"email": f"admin-{uuid4().hex[:10]}@example.test", "estado": estado},
    )
    return user_id


@pytest.mark.asyncio
async def test_new_application_notifies_each_active_admin_once(db_session: AsyncSession) -> None:
    listening = await _admin(db_session)
    silent = await _admin(db_session)
    inactive = await _admin(db_session, estado="INACTIVO")
    await db_session.execute(
        text(
            "INSERT INTO public.preferencia_usuario "
            "(usuario_id,notificaciones_internas,notificaciones_correo) VALUES (:id,false,false)"
        ),
        {"id": silent},
    )
    application_id = uuid4()
    try:
        for _ in range(2):  # un reintento de la misma transición no duplica
            await notify_admins(
                db_session,
                event=AdminEvent.NEW_APPLICATION,
                subject_id=application_id,
                title="Nueva postulación profesional",
                message="Ana Pérez postuló como Contadora.",
                destination=f"/app/admin/usuarios?tab=applications&postulacion={application_id}",
            )

        rows = (
            await db_session.execute(
                text(
                    "SELECT destinatario_usuario_id,empresa_id,canal "
                    "FROM public.notificacion_empresa "
                    "WHERE tipo='NEW_APPLICATION' AND dedupe_key LIKE :key"
                ),
                {"key": f"admin:NEW_APPLICATION:{application_id}:%"},
            )
        ).all()
        assert [(row.destinatario_usuario_id, row.empresa_id, row.canal) for row in rows] == [
            (listening, None, "INTERNO")
        ]
        emails = await db_session.scalar(
            text("SELECT count(*) FROM public.outbox_event WHERE idempotency_key LIKE :key"),
            {"key": f"admin:NEW_APPLICATION:{application_id}:%:email"},
        )
        assert emails == 1

        inbox = await list_notifications(db_session, listening)
        assert inbox.unread_count == 1
        assert inbox.items[0].empresa_id is None
        assert inbox.items[0].enlace_destino == (
            f"/app/admin/usuarios?tab=applications&postulacion={application_id}"
        )
        assert (await list_notifications(db_session, inactive)).items == []
    finally:
        await db_session.rollback()
