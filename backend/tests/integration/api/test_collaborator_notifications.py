"""Collaborator-owned notification preferences and inbox access."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import uuid4

import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.modules.collaborators.notification_schemas import CollaboratorNotificationCategory
from app.modules.collaborators.notifications import create_collaborator_notification
from app.modules.identity.email import LocalFileEmailAdapter
from app.modules.notifications.outbox import OutboxEvent, run_outbox_once
from app.modules.notifications.worker import _deliver_collaborator_notification_email
from tests.conftest import api_client
from tests.integration.api.test_company_registration import _login
from tests.integration.api.test_marketplace_payments import (
    _add_card,
    _checkout,
    _create_reservation,
    _prepared_paid_marketplace,
    _simulate,
)
from tests.integration.api.test_marketplace_reservations import _prepared_marketplace
from tests.integration.api.test_marketplace_search import _create_professional

PREFERENCES_PATH = "/api/v1/collaborators/me/notification-preferences"
INBOX_PATH = "/api/v1/collaborators/me/notifications"


@asynccontextmanager
async def _prepared_collaborator_notifications(
    migrated_database: str,
    db_session: AsyncSession,
    *,
    configure=None,
) -> AsyncIterator[dict[str, object]]:
    async with _prepared_marketplace(migrated_database, db_session) as base:
        profiles = base["profiles"]
        own_user_id = profiles[0][0]
        own_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"), {"id": own_user_id}
        )
        assert own_email is not None
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings, configure=configure) as client:
            csrf = await _login(client, own_email)
            yield {
                **base,
                "client": client,
                "csrf": csrf,
                "own_user_id": own_user_id,
                "own_collaborator_id": profiles[0][2],
                "own_email": own_email,
                "settings": settings,
                "session": db_session,
            }


def _headers(csrf: str) -> dict[str, str]:
    return {"X-CSRF-Token": csrf}


@pytest.mark.asyncio
async def test_preferences_return_server_defaults_and_persist_partial_updates(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_collaborator_notifications(migrated_database, db_session) as fixture:
        client = fixture["client"]
        csrf = str(fixture["csrf"])
        async with api_client(fixture["settings"]) as unauthenticated:
            anonymous = await unauthenticated.get(PREFERENCES_PATH)
            anonymous_inbox = await unauthenticated.get(INBOX_PATH)

        current = await client.get(PREFERENCES_PATH)
        assert current.status_code == 200, current.text
        assert current.json()["items"] == [
            {"categoria": "NEW_REQUEST", "correo_activo": True, "frecuencia": "INMEDIATA"},
            {
                "categoria": "APPOINTMENT_REMINDER",
                "correo_activo": True,
                "frecuencia": "INMEDIATA",
            },
            {
                "categoria": "CANCELLATION_RESCHEDULE",
                "correo_activo": True,
                "frecuencia": "INMEDIATA",
            },
            {"categoria": "NEW_REVIEW", "correo_activo": True, "frecuencia": "SEMANAL"},
            {"categoria": "PRODUCT_UPDATES", "correo_activo": True, "frecuencia": "SEMANAL"},
        ]
        frequency = await client.patch(
            f"{PREFERENCES_PATH}/NEW_REQUEST",
            json={"frecuencia": "SEMANAL"},
            headers=_headers(csrf),
        )
        email = await client.patch(
            f"{PREFERENCES_PATH}/NEW_REQUEST",
            json={"correo_activo": False},
            headers=_headers(csrf),
        )
        persisted = await client.get(PREFERENCES_PATH)

    assert anonymous.status_code == 401
    assert anonymous_inbox.status_code == 401
    assert frequency.status_code == 200, frequency.text
    assert frequency.json() == {
        "categoria": "NEW_REQUEST",
        "correo_activo": True,
        "frecuencia": "SEMANAL",
    }
    assert email.status_code == 200, email.text
    assert email.json() == {
        "categoria": "NEW_REQUEST",
        "correo_activo": False,
        "frecuencia": "SEMANAL",
    }
    assert persisted.json()["items"][0] == email.json()


@pytest.mark.asyncio
async def test_preferences_reject_invalid_frequency_and_require_csrf(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_collaborator_notifications(migrated_database, db_session) as fixture:
        client = fixture["client"]
        invalid = await client.patch(
            f"{PREFERENCES_PATH}/NEW_REQUEST",
            json={"frecuencia": "ANUAL"},
            headers=_headers(str(fixture["csrf"])),
        )
        extra = await client.patch(
            f"{PREFERENCES_PATH}/NEW_REQUEST",
            json={"correo_activo": False, "usuario_id": str(fixture["own_user_id"])},
            headers=_headers(str(fixture["csrf"])),
        )
        missing_csrf = await client.patch(
            f"{PREFERENCES_PATH}/NEW_REQUEST", json={"frecuencia": "NINGUNA"}
        )
        empty_patch = await client.patch(
            f"{PREFERENCES_PATH}/NEW_REQUEST", json={}, headers=_headers(str(fixture["csrf"]))
        )
        invalid_category = await client.patch(
            f"{PREFERENCES_PATH}/UNKNOWN",
            json={"frecuencia": "NINGUNA"},
            headers=_headers(str(fixture["csrf"])),
        )
        oversized_inbox = await client.get(f"{INBOX_PATH}?limit=101")
        unchanged = await client.get(PREFERENCES_PATH)

    assert invalid.status_code == 422
    assert extra.status_code == 422
    assert missing_csrf.status_code == 403
    assert empty_patch.status_code == 422
    assert invalid_category.status_code == 422
    assert oversized_inbox.status_code == 422
    assert unchanged.status_code == 200
    assert unchanged.json()["items"][0]["frecuencia"] == "INMEDIATA"
    assert unchanged.json()["items"][0]["correo_activo"] is True


@pytest.mark.asyncio
async def test_collaborator_inbox_is_private_and_read_state_persists(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_collaborator_notifications(migrated_database, db_session) as fixture:
        profiles = fixture["profiles"]
        foreign_profile = await _create_professional(
            db_session,
            names=("Notificación", "Privada"),
            specialty_code="TRIBUTARIO",
            rate=80,
            profession="Contadora",
            active_service=True,
        )
        profiles.append(foreign_profile)
        foreign_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"),
            {"id": foreign_profile[0]},
        )
        assert foreign_email is not None
        own_notification_id = await db_session.scalar(
            text(
                "INSERT INTO public.notificacion_colaborador "
                "(colaborador_id,tipo,titulo,mensaje,prioridad,canal,estado_envio,sent_at,"
                "enlace_destino) VALUES (:collaborator,'NEW_REQUEST','Nueva solicitud',"
                "'Tienes una nueva solicitud.','ALTA','INTERNO','ENVIADO',now(),"
                "'/app/solicitudes') RETURNING notificacion_colaborador_id"
            ),
            {"collaborator": fixture["own_collaborator_id"]},
        )
        foreign_notification_id = await db_session.scalar(
            text(
                "INSERT INTO public.notificacion_colaborador "
                "(colaborador_id,tipo,titulo,mensaje,prioridad,canal,estado_envio,sent_at) "
                "VALUES (:collaborator,'NEW_REQUEST','Aviso de otra persona',"
                "'No debe filtrarse a otro perfil.','NORMAL','INTERNO','ENVIADO',now()) "
                "RETURNING notificacion_colaborador_id"
            ),
            {"collaborator": foreign_profile[2]},
        )
        assert foreign_notification_id is not None
        await db_session.commit()

        own_client = fixture["client"]
        own_csrf = str(fixture["csrf"])
        own_inbox = await own_client.get(INBOX_PATH)
        async with api_client(fixture["settings"]) as foreign_client:
            foreign_csrf = await _login(foreign_client, foreign_email)
            foreign_inbox = await foreign_client.get(INBOX_PATH)
            foreign_read = await foreign_client.patch(
                f"{INBOX_PATH}/{own_notification_id}/read",
                headers=_headers(foreign_csrf),
            )
        missing_csrf = await own_client.patch(f"{INBOX_PATH}/{own_notification_id}/read")
        mark_read = await own_client.patch(
            f"{INBOX_PATH}/{own_notification_id}/read", headers=_headers(own_csrf)
        )
        read_again = await own_client.get(INBOX_PATH)

    assert own_inbox.status_code == 200, own_inbox.text
    assert [item["id"] for item in own_inbox.json()["items"]] == [str(own_notification_id)]
    assert foreign_inbox.status_code == 200
    assert [item["id"] for item in foreign_inbox.json()["items"]] == [str(foreign_notification_id)]
    assert str(own_notification_id) not in {item["id"] for item in foreign_inbox.json()["items"]}
    assert foreign_read.status_code == 404
    assert missing_csrf.status_code == 403
    assert mark_read.status_code == 200 and mark_read.json()["leida"] is True
    assert read_again.json()["items"][0]["leida"] is True


@pytest.mark.asyncio
async def test_paid_marketplace_request_creates_one_collaborator_notification(
    migrated_database: str, db_session: AsyncSession
) -> None:
    await db_session.execute(text("DELETE FROM public.outbox_event"))
    await db_session.commit()

    class RecordingEmailAdapter:
        def __init__(self) -> None:
            self.sent: list[tuple[str, str, str]] = []
            self.commit_visible: list[bool] = []

        async def send_notification(self, *, email: str, title: str, message: str) -> None:
            exists = await db_session.scalar(
                text(
                    "SELECT EXISTS(SELECT 1 FROM public.notificacion_colaborador "
                    "WHERE tipo='NEW_REQUEST' AND mensaje='Tienes una nueva solicitud de servicio. "
                    "Revisa tu bandeja para ver los detalles.')"
                ),
                {},
            )
            self.commit_visible.append(bool(exists))
            self.sent.append((email, title, message))

        async def send_notification_once(
            self, *, email: str, title: str, message: str, idempotency_key: str
        ) -> None:
            await self.send_notification(email=email, title=title, message=message)

    adapter = RecordingEmailAdapter()

    def configure(app: FastAPI) -> None:
        app.state.email_adapter = adapter

    async with _prepared_paid_marketplace(
        migrated_database, db_session, configure=configure
    ) as fixture:
        company_client = fixture["client"]
        company_csrf = str(fixture["csrf"])
        card = await _add_card(company_client, company_csrf, pan="4242424242424242", cvc="123")
        assert card.status_code == 201, card.text
        reservation = await _create_reservation(company_client, fixture)
        assert reservation.status_code == 201, reservation.text
        request_id = reservation.json()["id"]
        checkout = await _checkout(company_client, company_csrf, request_id)
        assert checkout.status_code == 201, checkout.text
        payment_id = checkout.json()["pago"]["id"]

        first_payment = await _simulate(
            company_client, company_csrf, payment_id, "payment.succeeded"
        )
        replay_payment = await _simulate(
            company_client, company_csrf, payment_id, "payment.succeeded"
        )

        collaborator_user_id = fixture["profiles"][0][0]
        collaborator_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"),
            {"id": collaborator_user_id},
        )
        assert collaborator_email is not None
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as collaborator_client:
            await _login(collaborator_client, collaborator_email)
            inbox = await collaborator_client.get(INBOX_PATH)
        email_jobs = (
            (
                await db_session.execute(
                    text(
                        "SELECT event_type,idempotency_key,payload FROM public.outbox_event "
                        "WHERE event_type='collaborator.notification_email_requested'"
                    )
                )
            )
            .mappings()
            .all()
        )
        assert adapter.sent == []
        assert adapter.commit_visible == []
        assert len(email_jobs) == 1
        assert email_jobs[0]["payload"] == {"notification_id": inbox.json()["items"][0]["id"]}
        assert email_jobs[0]["idempotency_key"] == (
            f"collaborator-notification:{inbox.json()['items'][0]['id']}:email"
        )
        factory = async_sessionmaker(db_session.bind, expire_on_commit=False)

        async def deliver(session: AsyncSession, event: OutboxEvent) -> None:
            await _deliver_collaborator_notification_email(session, event, adapter)

        assert await run_outbox_once(
            factory, {"collaborator.notification_email_requested": deliver}
        ) == (1, 0)
        assert await run_outbox_once(
            factory, {"collaborator.notification_email_requested": deliver}
        ) == (0, 0)

    assert first_payment.status_code == replay_payment.status_code == 200
    assert first_payment.json()["solicitud_estado"] == "ENVIADA"
    assert replay_payment.json()["solicitud_estado"] == "ENVIADA"
    assert inbox.status_code == 200, inbox.text
    assert len(inbox.json()["items"]) == 1
    assert inbox.json()["items"][0]["tipo"] == "NEW_REQUEST"
    assert inbox.json()["items"][0]["prioridad"] == "ALTA"
    assert len(adapter.sent) == 1
    assert adapter.sent[0][0] == collaborator_email
    assert adapter.sent[0][1] == "Tienes una nueva solicitud en SAFE"
    assert adapter.commit_visible == [True]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("correo_activo", "frecuencia"),
    [
        (False, "INMEDIATA"),
        (True, "DIARIA"),
        (True, "SEMANAL"),
        (True, "MENSUAL"),
        (True, "NINGUNA"),
    ],
)
async def test_email_preferences_never_suppress_internal_request_notification(
    migrated_database: str,
    db_session: AsyncSession,
    correo_activo: bool,
    frecuencia: str,
) -> None:
    await db_session.execute(text("DELETE FROM public.outbox_event"))
    await db_session.commit()

    class RecordingEmailAdapter:
        def __init__(self) -> None:
            self.sent: list[tuple[str, str, str]] = []

        async def send_notification(self, *, email: str, title: str, message: str) -> None:
            self.sent.append((email, title, message))

    adapter = RecordingEmailAdapter()

    def configure(app: FastAPI) -> None:
        app.state.email_adapter = adapter

    async with _prepared_paid_marketplace(
        migrated_database, db_session, configure=configure
    ) as fixture:
        collaborator_id = fixture["profiles"][0][2]
        await db_session.execute(
            text(
                "INSERT INTO public.preferencia_notificacion_colaborador "
                "(colaborador_id,categoria,correo_activo,frecuencia) "
                "VALUES (:collaborator,'NEW_REQUEST',:enabled,:frequency)"
            ),
            {
                "collaborator": collaborator_id,
                "enabled": correo_activo,
                "frequency": frecuencia,
            },
        )
        await db_session.commit()
        company_client = fixture["client"]
        csrf = str(fixture["csrf"])
        card = await _add_card(company_client, csrf, pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(company_client, fixture)
        assert card.status_code == 201, card.text
        assert reservation.status_code == 201, reservation.text
        checkout = await _checkout(company_client, csrf, reservation.json()["id"])
        assert checkout.status_code == 201, checkout.text
        payment = await _simulate(
            company_client, csrf, checkout.json()["pago"]["id"], "payment.succeeded"
        )
        notification_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.notificacion_colaborador "
                "WHERE colaborador_id=:collaborator AND tipo='NEW_REQUEST' AND canal='INTERNO'"
            ),
            {"collaborator": collaborator_id},
        )
        email_job_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.outbox_event "
                "WHERE event_type='collaborator.notification_email_requested'"
            )
        )

    assert payment.status_code == 200, payment.text
    assert notification_count == 1
    assert email_job_count == 0
    assert adapter.sent == []


@pytest.mark.asyncio
async def test_worker_rechecks_current_collaborator_email_preference(
    migrated_database: str, db_session: AsyncSession, tmp_path
) -> None:
    await db_session.execute(text("DELETE FROM public.outbox_event"))
    await db_session.commit()

    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        collaborator_id = fixture["profiles"][0][2]
        await create_collaborator_notification(
            db_session,
            collaborator_id=collaborator_id,
            category=CollaboratorNotificationCategory.NEW_REQUEST,
            title="Nueva solicitud de servicio",
            message="Revisa tu bandeja.",
            priority="ALTA",
            destination="/app/solicitudes",
        )
        await db_session.commit()
        notification_id = await db_session.scalar(
            text(
                "SELECT notificacion_colaborador_id FROM public.notificacion_colaborador "
                "WHERE colaborador_id=:collaborator AND tipo='NEW_REQUEST'"
            ),
            {"collaborator": collaborator_id},
        )
        assert notification_id is not None
        await db_session.execute(
            text(
                "INSERT INTO public.preferencia_notificacion_colaborador "
                "(colaborador_id,categoria,correo_activo,frecuencia) "
                "VALUES (:collaborator,'NEW_REQUEST',false,'INMEDIATA')"
            ),
            {"collaborator": collaborator_id},
        )
        await db_session.commit()

        settings = Settings(_env_file=None, database_url=migrated_database, email_sink_dir=tmp_path)
        adapter = LocalFileEmailAdapter(settings)
        factory = async_sessionmaker(db_session.bind, expire_on_commit=False)

        async def deliver(session: AsyncSession, event: OutboxEvent) -> None:
            await _deliver_collaborator_notification_email(session, event, adapter)

        assert await run_outbox_once(
            factory, {"collaborator.notification_email_requested": deliver}
        ) == (1, 0)
        status = await db_session.scalar(
            text("SELECT status FROM public.outbox_event WHERE payload->>'notification_id'=:id"),
            {"id": str(notification_id)},
        )

    assert status == "PROCESSED"
    assert list(tmp_path.glob("notification-*.json")) == []


@pytest.mark.asyncio
async def test_signed_marketplace_webhook_delivers_after_commit_only_once(
    migrated_database: str, db_session: AsyncSession
) -> None:
    await db_session.execute(text("DELETE FROM public.outbox_event"))
    await db_session.commit()

    class RecordingEmailAdapter:
        def __init__(self) -> None:
            self.sent: list[tuple[str, str, str]] = []
            self.commit_visible: list[bool] = []

        async def send_notification(self, *, email: str, title: str, message: str) -> None:
            exists = await db_session.scalar(
                text(
                    "SELECT EXISTS(SELECT 1 FROM public.notificacion_colaborador "
                    "WHERE tipo='NEW_REQUEST')"
                ),
                {},
            )
            self.commit_visible.append(bool(exists))
            self.sent.append((email, title, message))

        async def send_notification_once(
            self, *, email: str, title: str, message: str, idempotency_key: str
        ) -> None:
            await self.send_notification(email=email, title=title, message=message)

    adapter = RecordingEmailAdapter()
    captured_app: dict[str, FastAPI] = {}

    def configure(app: FastAPI) -> None:
        captured_app["app"] = app
        app.state.email_adapter = adapter

    async with _prepared_paid_marketplace(
        migrated_database, db_session, configure=configure
    ) as fixture:
        client = fixture["client"]
        card = await _add_card(client, str(fixture["csrf"]), pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        assert card.status_code == reservation.status_code == 201
        checkout = await _checkout(client, str(fixture["csrf"]), reservation.json()["id"])
        assert checkout.status_code == 201, checkout.text
        event = {
            "event_id": f"collaborator-notification-{uuid4().hex}",
            "type": "payment.succeeded",
            "payment_id": checkout.json()["pago"]["id"],
            "amount": checkout.json()["pago"]["monto"],
            "currency": checkout.json()["pago"]["moneda"],
        }
        raw_body = json.dumps(event, sort_keys=True, separators=(",", ":")).encode()
        signature = captured_app["app"].state.payment_gateway.sign_webhook(raw_body)
        headers = {"Content-Type": "application/json", "X-SAFE-Mock-Signature": signature}
        first = await client.post(
            "/api/v1/webhooks/payments/SAFE_MOCK", content=raw_body, headers=headers
        )
        replay = await client.post(
            "/api/v1/webhooks/payments/SAFE_MOCK", content=raw_body, headers=headers
        )
        collaborator_user_id = fixture["profiles"][0][0]
        collaborator_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"),
            {"id": collaborator_user_id},
        )
        event_row = (
            (
                await db_session.execute(
                    text(
                        "SELECT id,event_type,idempotency_key,payload,attempts "
                        "FROM public.outbox_event "
                        "WHERE event_type='collaborator.notification_email_requested'"
                    )
                )
            )
            .mappings()
            .one()
        )
        assert event_row["payload"] == {
            "notification_id": str(
                await db_session.scalar(
                    text(
                        "SELECT notificacion_colaborador_id "
                        "FROM public.notificacion_colaborador WHERE tipo='NEW_REQUEST'"
                    )
                )
            )
        }
        assert adapter.sent == []

        factory = async_sessionmaker(db_session.bind, expire_on_commit=False)

        async def deliver(session: AsyncSession, outbox_event: OutboxEvent) -> None:
            await _deliver_collaborator_notification_email(session, outbox_event, adapter)

        assert await run_outbox_once(
            factory, {"collaborator.notification_email_requested": deliver}
        ) == (1, 0)

    assert first.status_code == replay.status_code == 200
    assert first.json() == {"accepted": True, "duplicate": False}
    assert replay.json() == {"accepted": True, "duplicate": True}
    assert len(adapter.sent) == 1
    assert adapter.sent[0][0] == collaborator_email
    assert adapter.sent[0][1] == "Tienes una nueva solicitud en SAFE"
    assert adapter.commit_visible == [True]


@pytest.mark.asyncio
async def test_email_sink_failure_keeps_payment_and_in_app_notification_committed(
    migrated_database: str, db_session: AsyncSession
) -> None:
    class FailingEmailAdapter:
        async def send_notification_once(
            self, *, email: str, title: str, message: str, idempotency_key: str
        ) -> None:
            raise OSError("local sink unavailable")

    await db_session.execute(text("DELETE FROM public.outbox_event"))
    await db_session.commit()
    adapter = FailingEmailAdapter()

    def configure(app: FastAPI) -> None:
        app.state.email_adapter = adapter

    async with _prepared_paid_marketplace(
        migrated_database, db_session, configure=configure
    ) as fixture:
        client = fixture["client"]
        csrf = str(fixture["csrf"])
        card = await _add_card(client, csrf, pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        assert card.status_code == reservation.status_code == 201
        checkout = await _checkout(client, csrf, reservation.json()["id"])
        payment = await _simulate(client, csrf, checkout.json()["pago"]["id"], "payment.succeeded")
        notification_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.notificacion_colaborador "
                "WHERE colaborador_id=:collaborator AND tipo='NEW_REQUEST' AND canal='INTERNO'"
            ),
            {"collaborator": fixture["profiles"][0][2]},
        )
        factory = async_sessionmaker(db_session.bind, expire_on_commit=False)

        async def deliver(session: AsyncSession, event: OutboxEvent) -> None:
            await _deliver_collaborator_notification_email(session, event, adapter)

        assert await run_outbox_once(
            factory, {"collaborator.notification_email_requested": deliver}
        ) == (0, 1)
        outbox_state = (
            (
                await db_session.execute(
                    text(
                        "SELECT status,attempts,last_error_code FROM public.outbox_event "
                        "WHERE event_type='collaborator.notification_email_requested'"
                    )
                )
            )
            .mappings()
            .one()
        )

    assert payment.status_code == 200, payment.text
    assert payment.json()["solicitud_estado"] == "ENVIADA"
    assert notification_count == 1
    assert outbox_state == {
        "status": "PENDING",
        "attempts": 1,
        "last_error_code": "HANDLER_FAILED",
    }
