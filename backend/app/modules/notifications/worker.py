"""Worker de la outbox en PostgreSQL; el proceso se arranca con ``python -m app.worker``.

Usa el transporte de correo configurado (D07): sink en local/test, SMTP en despliegues.
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable, Sequence
from datetime import date
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.email import EmailAdapter, build_email_adapter
from app.core.logging import configure_logging
from app.db.session import create_db_engine, create_session_factory
from app.modules.notifications.digests import (
    DIGEST_EVENT,
    deliver_digest,
    enqueue_recent_digest_jobs,
)
from app.modules.notifications.email_templates import (
    EMAIL_NOTIFICATION_TYPES,
    render_collaborator_notification,
)
from app.modules.notifications.outbox import (
    OutboxEvent,
    OutboxHandler,
    enqueue_outbox_event,
    run_outbox_once,
)
from app.modules.notifications.retention import purge_email_sink, purge_expired_records
from app.modules.notifications.service import ecuador_today, process_reminders

_NOTIFICATION_EMAIL = text(
    "SELECT account.correo,notification.titulo,notification.mensaje,"
    "COALESCE(preference.notificaciones_correo,true) AS correo_activo "
    "FROM public.usuario account "
    "JOIN public.notificacion_empresa notification "
    "ON notification.destinatario_usuario_id=account.usuario_id "
    "LEFT JOIN public.preferencia_usuario preference ON preference.usuario_id=account.usuario_id "
    "WHERE account.usuario_id=:user_id "
    "AND notification.notificacion_empresa_id=:notification_id"
)
# Dueños de empresas activas que no apagaron los recordatorios; sin preferencias guardadas
# rigen los valores por defecto (todo encendido), como en `process_reminders`.
_REMINDER_USERS = text(
    "SELECT DISTINCT company.usuario_id FROM public.empresa company "
    "LEFT JOIN public.preferencia_usuario preference USING (usuario_id) "
    "WHERE company.estado='ACTIVA' "
    "AND COALESCE(preference.recordatorios_tributarios,true) "
    "AND (COALESCE(preference.notificaciones_internas,true) "
    "OR COALESCE(preference.notificaciones_correo,true)) ORDER BY company.usuario_id"
)
_COLLABORATOR_NOTIFICATION_EMAIL = text(
    "SELECT account.correo,notification.tipo,notification.titulo,notification.mensaje,"
    "COALESCE(preference.correo_activo,true) AS correo_activo,"
    "COALESCE(preference.frecuencia,CASE notification.tipo WHEN 'NEW_REVIEW' THEN 'SEMANAL' "
    "ELSE 'INMEDIATA' END) AS frecuencia "
    "FROM public.notificacion_colaborador notification "
    "LEFT JOIN public.colaborador collaborator USING(colaborador_id) "
    "LEFT JOIN public.usuario account USING(usuario_id) "
    "LEFT JOIN public.preferencia_notificacion_colaborador preference "
    "ON preference.colaborador_id=notification.colaborador_id "
    "AND preference.categoria=notification.tipo "
    "WHERE notification.notificacion_colaborador_id=CAST(:notification_id AS uuid) "
    "AND notification.canal='INTERNO' AND notification.tipo=ANY(:email_types)"
)
logger = logging.getLogger(__name__)


async def _deliver_notification_email(
    session: AsyncSession, event: OutboxEvent, adapter: EmailAdapter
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
    if not row["correo_activo"]:
        return
    send_once = getattr(adapter, "send_notification_once", None)
    if send_once is None:
        raise RuntimeError("email adapter does not support idempotent notification delivery")
    await send_once(
        email=row["correo"],
        title=row["titulo"],
        message=row["mensaje"],
        idempotency_key=event.idempotency_key,
    )


async def _deliver_collaborator_notification_email(
    session: AsyncSession, event: OutboxEvent, adapter: EmailAdapter
) -> None:
    row = (
        (
            await session.execute(
                _COLLABORATOR_NOTIFICATION_EMAIL,
                {
                    "notification_id": event.payload["notification_id"],
                    "email_types": list(EMAIL_NOTIFICATION_TYPES),
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        return
    if row["correo"] is None:
        raise LookupError("collaborator email recipient no longer exists")
    if not row["correo_activo"] or row["frecuencia"] != "INMEDIATA":
        return
    rendered = render_collaborator_notification(
        row["tipo"], title=row["titulo"], message=row["mensaje"]
    )
    send_once = getattr(adapter, "send_notification_once", None)
    if send_once is None:
        raise RuntimeError("email adapter does not support idempotent notification delivery")
    await send_once(
        email=row["correo"],
        title=rendered.subject,
        message=rendered.body,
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


PeriodicTask = Callable[[async_sessionmaker[AsyncSession], Settings], Awaitable[None]]


async def run(periodic: Sequence[PeriodicTask] = ()) -> None:
    """Bucle del worker; `periodic` corre en cada ciclo, cada tarea aislada de las demás."""
    settings = Settings()
    configure_logging(settings.log_level)
    engine = create_db_engine(settings)
    session_factory = create_session_factory(engine)
    adapter = build_email_adapter(settings)
    logger.info(
        "Worker de notificaciones iniciado.", extra={"event": "notifications_worker_started"}
    )

    async def reminders(session: AsyncSession, event: OutboxEvent) -> None:
        await _process_reminder_job(session, event)

    handlers: dict[str, OutboxHandler] = {"notification.reminders_requested": reminders}
    if adapter is not None:

        async def deliver(session: AsyncSession, event: OutboxEvent) -> None:
            await _deliver_notification_email(session, event, adapter)

        async def digest(session: AsyncSession, event: OutboxEvent) -> None:
            await deliver_digest(session, event, adapter)

        async def deliver_collaborator(session: AsyncSession, event: OutboxEvent) -> None:
            await _deliver_collaborator_notification_email(session, event, adapter)

        handlers.update(
            {
                "notification.email_requested": deliver,
                "collaborator.notification_email_requested": deliver_collaborator,
                DIGEST_EVENT: digest,
            }
        )
    else:
        logger.info(
            "Worker de avisos internos iniciado sin transporte de correo.",
            extra={"event": "notifications_worker_email_disabled"},
        )
    try:
        scheduled_date: date | None = None
        while True:
            try:
                today = ecuador_today()
                if today != scheduled_date:
                    await _enqueue_daily_reminder_jobs(session_factory, today)
                    async with session_factory() as session:
                        await enqueue_recent_digest_jobs(session, today)
                        await session.commit()
                    async with session_factory() as session:
                        deleted = await purge_expired_records(session)
                        await session.commit()
                    deleted["email_sink"] = purge_email_sink(settings.email_sink_dir)
                    logger.info(
                        "Purga diaria de datos vencidos.",
                        extra={"event": "retention_purge", "context": deleted},
                    )
                    scheduled_date = today
                await run_outbox_once(
                    session_factory,
                    handlers,
                    event_types=None if adapter is not None else handlers.keys(),
                )
            except Exception:
                logger.warning(
                    "Falló una iteración del worker; se reintentará en el siguiente ciclo.",
                    extra={"event": "outbox_iteration_failed"},
                )
            for task in periodic:
                try:
                    await task(session_factory, settings)
                except Exception:
                    logger.exception(
                        "Falló una tarea periódica del worker.",
                        extra={"event": "worker_periodic_failed"},
                    )
            await asyncio.sleep(30)
    finally:
        await engine.dispose()
