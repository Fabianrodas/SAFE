"""Durable reminders, preference enforcement, and user-scoped notification inbox."""

import asyncio
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.modules.identity.email import LocalFileEmailAdapter
from app.modules.notifications.outbox import OutboxEvent, enqueue_outbox_event, run_outbox_once
from app.modules.notifications.service import ecuador_today, process_reminders
from app.modules.notifications.worker import (
    _deliver_notification_email,
    _enqueue_daily_reminder_jobs,
)
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration, _login
from tests.integration.api.test_financial_drafts import _register_company


async def test_reminders_are_preference_aware_idempotent_and_user_scoped(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    other_company_id: str | None = None
    obligation_id = uuid4()
    instance_id = uuid4()
    legacy_instance_id = uuid4()
    completed_obligation_id = uuid4()
    completed_instance_id = uuid4()
    holiday_parameter_id = uuid4()
    code = f"NOTICE_{uuid4().hex[:12]}"
    due_date = ecuador_today() + timedelta(days=14)
    catch_up_date = due_date - timedelta(days=5)
    catch_up_query = f"?as_of={catch_up_date.isoformat()}"
    try:
        async with api_client(settings) as client:
            unauthenticated = await client.get("/api/v1/notifications")
            company_id, _ = await _register_company(db_session, client, email)
            other_company_id, _ = await _register_company(db_session, client, other_email)
            csrf = await _login(client, email)
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion "
                    "(obligacion_id,codigo,nombre,categoria,periodicidad) "
                    "VALUES (:id,:code,'Recordatorio de prueba','TRIBUTARIA','MENSUAL')"
                ),
                {"id": obligation_id, "code": code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo "
                    "(parametro_normativo_id,codigo,nombre,categoria,tipo_valor,valor,fuente,"
                    "vigente_desde,activo) VALUES (:id,:code,'Calendario de prueba','TRIBUTARIO',"
                    "'TABLA','{}'::jsonb,'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
                    "'2026-01-01',true)"
                ),
                {"id": holiday_parameter_id, "code": f"NOTICE_CAL_{uuid4().hex[:10]}"},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,"
                    "periodicidad_aplicada,fecha_limite,fecha_calculada,parametro_feriados_id,"
                    "estado_calculo,recordatorio_activo,antelacion_dias) "
                    "VALUES (:id,:company,:obligation,'2026-08-01','2026-08-31','MENSUAL',"
                    ":due_date,:due_date,:calendar,'CALCULADA',true,7)"
                ),
                {
                    "id": instance_id,
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "calendar": holiday_parameter_id,
                    "due_date": due_date,
                },
            )
            # Legacy dates must never send alerts, even if a prior version had a reminder enabled.
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,"
                    "periodicidad_aplicada,fecha_limite,recordatorio_activo,antelacion_dias) "
                    "VALUES (:id,:company,:obligation,'2026-07-01','2026-07-31','MENSUAL',"
                    ":due_date,true,7)"
                ),
                {
                    "id": legacy_instance_id,
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "due_date": due_date,
                },
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion "
                    "(obligacion_id,codigo,nombre,categoria,periodicidad) "
                    "VALUES (:id,:code,'Recordatorio ya cumplido','TRIBUTARIA','MENSUAL')"
                ),
                {"id": completed_obligation_id, "code": f"{code}_DONE"},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,"
                    "periodicidad_aplicada,fecha_limite,fecha_calculada,parametro_feriados_id,"
                    "estado_calculo,recordatorio_activo,antelacion_dias) "
                    "VALUES (:id,:company,:obligation,'2026-09-01','2026-09-30','MENSUAL',"
                    ":due_date,:due_date,:calendar,'CALCULADA',false,7)"
                ),
                {
                    "id": completed_instance_id,
                    "company": UUID(company_id),
                    "obligation": completed_obligation_id,
                    "calendar": holiday_parameter_id,
                    "due_date": due_date,
                },
            )
            await db_session.commit()

            # A disabled preference must prevent both internal reminders and optional email.
            await client.patch(
                "/api/v1/account/preferences",
                json={"recordatorios_tributarios": False},
                headers={"X-CSRF-Token": csrf},
            )
            disabled = await client.post(
                "/api/v1/notifications/reminders/process?as_of=2026-09-22",
                headers={"X-CSRF-Token": csrf},
            )
            disabled_reminder_jobs = await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.outbox_event "
                    "WHERE event_type='notification.reminders_requested' "
                    "AND idempotency_key LIKE :key_prefix"
                ),
                {"key_prefix": f"reminder-sweep:{user_id}:%"},
            )
            assert disabled_reminder_jobs == 0
            await client.patch(
                "/api/v1/account/preferences",
                json={"recordatorios_tributarios": True},
                headers={"X-CSRF-Token": csrf},
            )
            resumed_reminder_jobs = await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.outbox_event "
                    "WHERE event_type='notification.reminders_requested' "
                    "AND idempotency_key LIKE :key_prefix"
                ),
                {"key_prefix": f"reminder-sweep:{user_id}:%"},
            )
            assert resumed_reminder_jobs == 1
            configured = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{instance_id}/reminder",
                json={"activo": True, "dias_anticipacion": 7},
                headers={"X-CSRF-Token": csrf},
            )
            changed = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{instance_id}/reminder",
                json={"activo": True, "dias_anticipacion": 5},
                headers={"X-CSRF-Token": csrf},
            )
            too_late = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{instance_id}/reminder",
                json={"activo": True, "dias_anticipacion": 90},
                headers={"X-CSRF-Token": csrf},
            )
            restored = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{instance_id}/reminder",
                json={"activo": True, "dias_anticipacion": 7},
                headers={"X-CSRF-Token": csrf},
            )
            completed_reminder = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{completed_instance_id}/reminder",
                json={"activo": True, "dias_anticipacion": 7},
                headers={"X-CSRF-Token": csrf},
            )
            completed_obligation = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{completed_instance_id}/complete",
                json={},
                headers={"X-CSRF-Token": csrf},
            )
            completed_reminder_state = await db_session.execute(
                text(
                    "SELECT recordatorio_activo,recordatorio_at FROM public.obligacion_empresa "
                    "WHERE obligacion_empresa_id=:id"
                ),
                {"id": completed_instance_id},
            )
            completed_reminder_values = completed_reminder_state.mappings().one()
            legacy_reminder_update = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{legacy_instance_id}/reminder",
                json={"activo": True, "dias_anticipacion": 7},
                headers={"X-CSRF-Token": csrf},
            )
            missing_csrf = await client.post(
                f"/api/v1/notifications/reminders/process{catch_up_query}"
            )
            first, concurrent = await asyncio.gather(
                *(
                    client.post(
                        f"/api/v1/notifications/reminders/process{catch_up_query}",
                        headers={"X-CSRF-Token": csrf},
                    )
                    for _ in range(2)
                )
            )
            repeated = await client.post(
                f"/api/v1/notifications/reminders/process{catch_up_query}",
                headers={"X-CSRF-Token": csrf},
            )
            scheduled_at = await db_session.scalar(
                text(
                    "SELECT recordatorio_at FROM public.obligacion_empresa "
                    "WHERE obligacion_empresa_id=:id"
                ),
                {"id": instance_id},
            )
            deactivated = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{instance_id}/reminder",
                json={"activo": False, "dias_anticipacion": 7},
                headers={"X-CSRF-Token": csrf},
            )
            unscheduled_at = await db_session.scalar(
                text(
                    "SELECT recordatorio_at FROM public.obligacion_empresa "
                    "WHERE obligacion_empresa_id=:id"
                ),
                {"id": instance_id},
            )
            inbox = await client.get("/api/v1/notifications")
            async with api_client(settings) as other_client:
                other_csrf = await _login(other_client, other_email)
                other_inbox = await other_client.get("/api/v1/notifications")
                foreign_read = await other_client.patch(
                    f"/api/v1/notifications/{inbox.json()['items'][0]['id']}/read",
                    headers={"X-CSRF-Token": other_csrf},
                )
            mark_read = await client.patch(
                f"/api/v1/notifications/{inbox.json()['items'][0]['id']}/read",
                headers={"X-CSRF-Token": csrf},
            )
            read_inbox = await client.get("/api/v1/notifications")

        assert disabled.status_code == 200 and disabled.json()["created_count"] == 0
        assert unauthenticated.status_code == 401
        assert missing_csrf.status_code == 403
        assert configured.status_code == 200 and configured.json()["dias_anticipacion"] == 7
        assert changed.status_code == 200 and changed.json()["dias_anticipacion"] == 5
        assert too_late.status_code == 422
        assert too_late.json()["error"]["code"] == "OBLIGATION_REMINDER_DATE_PASSED"
        assert too_late.json()["error"]["field_errors"]["dias_anticipacion"]
        assert restored.status_code == 200 and restored.json()["dias_anticipacion"] == 7
        assert completed_reminder.status_code == 200
        assert completed_obligation.status_code == 200
        assert completed_obligation.json()["estado"] == "CUMPLIDA"
        assert completed_reminder_values["recordatorio_activo"] is False
        assert completed_reminder_values["recordatorio_at"] is None
        assert scheduled_at is not None
        scheduled_day = scheduled_at.astimezone(ZoneInfo("America/Guayaquil")).date()
        assert scheduled_day == due_date - timedelta(days=7)
        assert unscheduled_at is None
        assert deactivated.status_code == 200 and deactivated.json()["activo"] is False
        assert legacy_reminder_update.status_code == 404
        assert first.status_code == concurrent.status_code == 200
        assert first.json()["created_count"] + concurrent.json()["created_count"] == 1
        assert repeated.status_code == 200 and repeated.json()["created_count"] == 0
        assert inbox.status_code == other_inbox.status_code == 200
        assert len(inbox.json()["items"]) == 1
        # SAFE-20: el aviso abre el detalle real de la obligación, no una URL con parámetro.
        assert re.fullmatch(
            r"/app/obligaciones/[0-9a-f-]{36}", inbox.json()["items"][0]["enlace_destino"]
        )
        assert all(
            item["enlace_destino"] != f"/app/obligaciones?obligation={completed_instance_id}"
            for item in inbox.json()["items"]
        )
        assert other_inbox.json()["items"] == []
        assert foreign_read.status_code == 404
        assert mark_read.status_code == 200 and mark_read.json()["leida"] is True
        assert read_inbox.json()["items"][0]["leida"] is True
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.obligacion_empresa "
                "WHERE obligacion_empresa_id IN (:id,:legacy_id,:completed_id)"
            ),
            {
                "id": instance_id,
                "legacy_id": legacy_instance_id,
                "completed_id": completed_instance_id,
            },
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": holiday_parameter_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
            {"id": completed_obligation_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"), {"id": obligation_id}
        )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)


async def test_notification_email_is_queued_with_durable_inbox_item(
    migrated_database: str, db_session: AsyncSession, tmp_path
) -> None:
    # Tests share the disposable PostgreSQL schema within a pytest session.
    # Remove earlier outbox fixtures so this worker assertion is scoped here.
    await db_session.execute(text("DELETE FROM public.outbox_event"))
    await db_session.commit()
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database, email_sink_dir=tmp_path)
    company_id: str | None = None
    obligation_id = uuid4()
    instance_id = uuid4()
    holiday_parameter_id = uuid4()
    code = f"MAIL_{uuid4().hex[:12]}"
    due_date = ecuador_today() + timedelta(days=14)
    reminder_date = due_date - timedelta(days=7)

    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
            csrf = await _login(client, email)
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion "
                    "(obligacion_id,codigo,nombre,categoria,periodicidad) "
                    "VALUES (:id,:code,'Correo de prueba','TRIBUTARIA','MENSUAL')"
                ),
                {"id": obligation_id, "code": code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo "
                    "(parametro_normativo_id,codigo,nombre,categoria,tipo_valor,valor,fuente,"
                    "vigente_desde,activo) VALUES (:id,:code,'Calendario de prueba','TRIBUTARIO',"
                    "'TABLA','{}'::jsonb,'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
                    "'2026-01-01',true)"
                ),
                {"id": holiday_parameter_id, "code": f"MAIL_CAL_{uuid4().hex[:10]}"},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,"
                    "periodicidad_aplicada,fecha_limite,fecha_calculada,parametro_feriados_id,"
                    "estado_calculo,recordatorio_activo,antelacion_dias) "
                    "VALUES (:id,:company,:obligation,'2026-08-01','2026-08-31','MENSUAL',"
                    ":due_date,:due_date,:calendar,'CALCULADA',true,7)"
                ),
                {
                    "id": instance_id,
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "calendar": holiday_parameter_id,
                    "due_date": due_date,
                },
            )
            await db_session.commit()
            await client.patch(
                "/api/v1/account/preferences",
                json={"notificaciones_correo": True},
                headers={"X-CSRF-Token": csrf},
            )
            await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{instance_id}/reminder",
                json={"activo": True, "dias_anticipacion": 7},
                headers={"X-CSRF-Token": csrf},
            )
            processed = await client.post(
                f"/api/v1/notifications/reminders/process?as_of={reminder_date.isoformat()}",
                headers={"X-CSRF-Token": csrf},
            )
            inbox = await client.get("/api/v1/notifications")
        assert processed.status_code == 200, processed.text
        assert processed.json()["created_count"] == 1
        assert processed.json()["email_queued_count"] == 1
        assert processed.json()["email_failed_count"] == 0
        assert len(inbox.json()["items"]) == 1
        queued = await db_session.execute(
            text(
                "SELECT count(*) FROM public.outbox_event "
                "WHERE event_type='notification.email_requested' AND status='PENDING' "
                "AND payload->>'user_id'=:user_id"
            ).bindparams(user_id=str(user_id))
        )
        assert queued.scalar_one() == 1
        factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
        adapter = LocalFileEmailAdapter(settings)

        async def deliver(session: AsyncSession, event: OutboxEvent) -> None:
            await _deliver_notification_email(session, event, adapter)

        handlers = {"notification.email_requested": deliver}
        assert await run_outbox_once(factory, handlers) == (1, 0)
        assert len(list(tmp_path.glob("notification-*.json"))) == 1
        assert await run_outbox_once(factory, handlers) == (0, 0)
        assert len(list(tmp_path.glob("notification-*.json"))) == 1
    finally:
        await db_session.execute(
            text("DELETE FROM public.obligacion_empresa WHERE obligacion_empresa_id=:id"),
            {"id": instance_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": holiday_parameter_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"), {"id": obligation_id}
        )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)


async def test_company_email_worker_rechecks_current_correspondence_preference(
    migrated_database: str, db_session: AsyncSession, tmp_path
) -> None:
    await db_session.execute(text("DELETE FROM public.outbox_event"))
    await db_session.commit()
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database, email_sink_dir=tmp_path)
    company_id: str | None = None
    notification_id = uuid4()
    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
            await db_session.execute(
                text(
                    "INSERT INTO public.preferencia_usuario (usuario_id,notificaciones_correo) "
                    "VALUES (:user,false) ON CONFLICT (usuario_id) DO UPDATE "
                    "SET notificaciones_correo=false"
                ),
                {"user": user_id},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.notificacion_empresa "
                    "(notificacion_empresa_id,empresa_id,destinatario_usuario_id,dedupe_key,"
                    "tipo,titulo,mensaje,"
                    "prioridad,canal,estado_envio,sent_at) "
                    "VALUES (:notification,:company,:user,:dedupe,'RECORDATORIO_TRIBUTARIO',"
                    "'Vence pronto',"
                    "'Hay una obligación próxima.','NORMAL','INTERNO','ENVIADO',now())"
                ),
                {
                    "notification": notification_id,
                    "company": UUID(company_id),
                    "user": user_id,
                    "dedupe": f"preference-test:{uuid4()}",
                },
            )
            await enqueue_outbox_event(
                db_session,
                event_type="notification.email_requested",
                idempotency_key=f"preference-test:{uuid4()}:email",
                payload={"notification_id": str(notification_id), "user_id": str(user_id)},
            )
            await db_session.commit()

        adapter = LocalFileEmailAdapter(settings)
        factory = async_sessionmaker(db_session.bind, expire_on_commit=False)

        async def deliver(session: AsyncSession, event: OutboxEvent) -> None:
            await _deliver_notification_email(session, event, adapter)

        assert await run_outbox_once(factory, {"notification.email_requested": deliver}) == (1, 0)
        outbox_status = await db_session.scalar(
            text(
                "SELECT status FROM public.outbox_event "
                "WHERE idempotency_key LIKE 'preference-test:%'"
            )
        )
        assert outbox_status == "PROCESSED"
        assert list(tmp_path.glob("notification-*.json")) == []
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


@asynccontextmanager
async def _company_with_due_reminder(
    migrated_database: str, db_session: AsyncSession
) -> AsyncIterator[tuple[UUID, str]]:
    """Empresa ficticia con una obligación calculada que entra hoy en su ventana de aviso."""
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    obligation_id, instance_id, calendar_id = uuid4(), uuid4(), uuid4()
    due_date = ecuador_today() + timedelta(days=3)
    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
        await db_session.execute(
            text(
                "INSERT INTO public.obligacion "
                "(obligacion_id,codigo,nombre,categoria,periodicidad) "
                "VALUES (:id,:code,'Canal de recordatorio','TRIBUTARIA','MENSUAL')"
            ),
            {"id": obligation_id, "code": f"CHANNEL_{uuid4().hex[:12]}"},
        )
        await db_session.execute(
            text(
                "INSERT INTO public.parametro_normativo "
                "(parametro_normativo_id,codigo,nombre,categoria,tipo_valor,valor,fuente,"
                "vigente_desde,activo) VALUES (:id,:code,'Calendario de prueba','TRIBUTARIO',"
                "'TABLA','{}'::jsonb,'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
                "'2026-01-01',true)"
            ),
            {"id": calendar_id, "code": f"CHANNEL_CAL_{uuid4().hex[:10]}"},
        )
        await db_session.execute(
            text(
                "INSERT INTO public.obligacion_empresa "
                "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,"
                "periodicidad_aplicada,fecha_limite,fecha_calculada,parametro_feriados_id,"
                "estado_calculo,recordatorio_activo,antelacion_dias) "
                "VALUES (:id,:company,:obligation,'2026-11-01','2026-11-30','MENSUAL',"
                ":due_date,:due_date,:calendar,'CALCULADA',true,7)"
            ),
            {
                "id": instance_id,
                "company": UUID(company_id),
                "obligation": obligation_id,
                "calendar": calendar_id,
                "due_date": due_date,
            },
        )
        await db_session.commit()
        yield user_id, company_id
    finally:
        await db_session.rollback()
        await db_session.execute(
            text("DELETE FROM public.notificacion_empresa WHERE destinatario_usuario_id=:id"),
            {"id": user_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion_empresa WHERE obligacion_empresa_id=:id"),
            {"id": instance_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": calendar_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"), {"id": obligation_id}
        )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)


async def _reminder_rows(db_session: AsyncSession, user_id: UUID) -> list[dict[str, object]]:
    rows = await db_session.execute(
        text(
            "SELECT canal,leida FROM public.notificacion_empresa "
            "WHERE destinatario_usuario_id=:id AND tipo='RECORDATORIO_TRIBUTARIO'"
        ),
        {"id": user_id},
    )
    return [dict(row) for row in rows.mappings()]


async def test_tax_reminder_email_survives_an_inbox_turned_off(
    migrated_database: str, db_session: AsyncSession
) -> None:
    """SAFE-20: apagar la bandeja no apaga el correo del recordatorio tributario."""
    async with _company_with_due_reminder(migrated_database, db_session) as (user_id, _):
        await db_session.execute(
            text(
                "INSERT INTO public.preferencia_usuario "
                "(usuario_id,notificaciones_internas,notificaciones_correo,"
                "recordatorios_tributarios) "
                "VALUES (:id,false,true,true) ON CONFLICT (usuario_id) DO UPDATE SET "
                "notificaciones_internas=false,notificaciones_correo=true,"
                "recordatorios_tributarios=true"
            ),
            {"id": user_id},
        )
        await db_session.commit()

        created, email = await process_reminders(db_session, user_id, ecuador_today())
        await db_session.commit()

        assert len(created) == 1
        assert email is not None
        assert await _reminder_rows(db_session, user_id) == [{"canal": "CORREO", "leida": True}]


async def test_tax_reminders_use_product_defaults_without_saved_preferences(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _company_with_due_reminder(migrated_database, db_session) as (user_id, _):
        await db_session.execute(
            text("DELETE FROM public.preferencia_usuario WHERE usuario_id=:id"), {"id": user_id}
        )
        await db_session.commit()

        created, email = await process_reminders(db_session, user_id, ecuador_today())
        await db_session.commit()

        assert len(created) == 1
        assert email is not None
        assert await _reminder_rows(db_session, user_id) == [{"canal": "INTERNO", "leida": False}]


async def test_daily_reminder_sweep_includes_owners_without_saved_preferences(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _company_with_due_reminder(migrated_database, db_session) as (user_id, _):
        await db_session.execute(
            text("DELETE FROM public.preferencia_usuario WHERE usuario_id=:id"), {"id": user_id}
        )
        await db_session.commit()
        as_of = ecuador_today()
        key = f"reminder-sweep:{user_id}:{as_of.isoformat()}"
        try:
            factory = async_sessionmaker(db_session.bind, expire_on_commit=False)
            await _enqueue_daily_reminder_jobs(factory, as_of)
            queued = await db_session.scalar(
                text("SELECT count(*) FROM public.outbox_event WHERE idempotency_key=:key"),
                {"key": key},
            )
        finally:
            await db_session.execute(
                text("DELETE FROM public.outbox_event WHERE idempotency_key=:key"), {"key": key}
            )
            await db_session.commit()

        assert queued == 1
