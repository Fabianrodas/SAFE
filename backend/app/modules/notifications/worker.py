"""Local PostgreSQL outbox polling worker: ``python -m app.modules.notifications.worker``."""

import asyncio
import logging
from datetime import date
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.db.session import create_db_engine, create_session_factory
from app.modules.identity.email import LocalFileEmailAdapter
from app.modules.notifications.outbox import (
    OutboxEvent,
    OutboxHandler,
    enqueue_outbox_event,
    run_outbox_once,
)
from app.modules.notifications.service import process_reminders

_NOTIFICATION_EMAIL = text(
    "SELECT account.correo,notification.titulo,notification.mensaje "
    "FROM public.usuario account "
    "JOIN public.notificacion_empresa notification "
    "ON notification.destinatario_usuario_id=account.usuario_id "
    "WHERE account.usuario_id=:user_id "
    "AND notification.notificacion_empresa_id=:notification_id"
)
_REMINDER_USERS = text(
    "SELECT usuario_id FROM public.preferencia_usuario "
    "WHERE notificaciones_internas AND recordatorios_tributarios ORDER BY usuario_id"
)
logger = logging.getLogger(__name__)


async def _deliver_notification_email(
    session: AsyncSession, event: OutboxEvent, adapter: LocalFileEmailAdapter
) -> None:
    row = (
        (
            await session.execute(
                _NOTIFICATION_EMAIL,
                {
                    "user_id": event.payload["user_id"],
                    "notification_id": event.payload["notification_id"],
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise LookupError("notification target no longer exists")
    send_once = getattr(adapter, "send_notification_once", None)
    if send_once is None:
        raise RuntimeError("email adapter does not support idempotent notification delivery")
    await send_once(
        email=row["correo"],
        title=row["titulo"],
        message=row["mensaje"],
        idempotency_key=event.idempotency_key,
    )


async def _process_reminder_job(session: AsyncSession, event: OutboxEvent) -> None:
    await process_reminders(
        session,
        UUID(event.payload["user_id"]),
        date.fromisoformat(event.payload["as_of"]),
    )


async def _enqueue_daily_reminder_jobs(
    session_factory: async_sessionmaker[AsyncSession], as_of: date
) -> None:
    """Persist one idempotent reminder job per opted-in user and local date."""
    async with session_factory() as session:
        users = (await session.execute(_REMINDER_USERS)).scalars()
        for user_id in users:
            await enqueue_outbox_event(
                session,
                event_type="notification.reminders_requested",
                idempotency_key=f"reminder-sweep:{user_id}:{as_of.isoformat()}",
                payload={"user_id": str(user_id), "as_of": as_of.isoformat()},
            )
        await session.commit()


async def run() -> None:
    settings = Settings()
    if settings.environment not in ("local", "test"):
        raise RuntimeError("D07 sigue abierto: el worker solo permite el sink local en local/test")
    engine = create_db_engine(settings)
    session_factory = create_session_factory(engine)
    adapter = LocalFileEmailAdapter(settings)

    async def deliver(session: AsyncSession, event: OutboxEvent) -> None:
        await _deliver_notification_email(session, event, adapter)

    async def reminders(session: AsyncSession, event: OutboxEvent) -> None:
        await _process_reminder_job(session, event)

    handlers: dict[str, OutboxHandler] = {
        "notification.email_requested": deliver,
        "notification.reminders_requested": reminders,
    }
    try:
        scheduled_date: date | None = None
        while True:
            try:
                today = date.today()
                if today != scheduled_date:
                    await _enqueue_daily_reminder_jobs(session_factory, today)
                    scheduled_date = today
                await run_outbox_once(session_factory, handlers)
            except Exception:
                logger.warning(
                    "Falló una iteración del worker; se reintentará en el siguiente ciclo.",
                    extra={"event": "outbox_iteration_failed"},
                )
            await asyncio.sleep(30)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run())
