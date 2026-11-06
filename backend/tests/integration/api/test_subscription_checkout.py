"""Checkout idempotency and signed mock payment webhook integration tests."""

import asyncio
import json
from uuid import UUID, uuid4

from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import _login
from tests.integration.api.test_payment_methods import _add_card


async def _cleanup(session: AsyncSession, user_id: UUID) -> None:
    await session.execute(
        text(
            "DELETE FROM public.pago p USING public.suscripcion s "
            "WHERE p.suscripcion_id=s.suscripcion_id AND s.usuario_id=:id"
        ),
        {"id": user_id},
    )
    await session.execute(
        text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.execute(
        text("DELETE FROM public.metodo_pago WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.commit()
    await cleanup_user(session, user_id)


async def _due_subscription(session: AsyncSession, user_id: UUID) -> None:
    await session.execute(
        text(
            "UPDATE public.suscripcion SET estado='VENCIDA',fecha_inicio=CURRENT_DATE-8,"
            "fecha_fin=CURRENT_DATE-1,proxima_renovacion=CURRENT_DATE-1 "
            "WHERE usuario_id=:id"
        ),
        {"id": user_id},
    )
    await session.commit()


async def _start_checkout(
    client: AsyncClient,
    csrf: str,
    key: str | None = None,
    *,
    plan_code: str = "ESENCIAL",
):
    return await client.post(
        "/api/v1/me/subscription/checkout-intents",
        json={"plan_code": plan_code},
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": key or str(uuid4())},
    )


async def test_checkout_is_server_priced_and_idempotent_for_same_request(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            await _add_card(client, csrf, pan="4242424242424242", cvc="123")
            await _due_subscription(db_session, user_id)
            key = str(uuid4())
            first, replay = await asyncio.gather(
                _start_checkout(client, csrf, key), _start_checkout(client, csrf, key)
            )
            changed_request = await _start_checkout(client, csrf, key, plan_code="CORPORATIVO")
            second_intent = await _start_checkout(client, csrf, str(uuid4()))
            history = await client.get("/api/v1/me/payments")

        assert first.status_code == 201, first.text
        assert replay.status_code == 200, replay.text
        assert replay.json() == first.json()
        assert changed_request.status_code == 409
        assert changed_request.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"
        assert second_intent.status_code == 409
        assert second_intent.json()["error"]["code"] == "CHECKOUT_ALREADY_PENDING"
        assert history.status_code == 200
        assert history.json() == [first.json()]
        assert first.json()["estado"] == "PENDIENTE"
        assert first.json()["monto"] == "29.00"
        assert first.json()["moneda"] == "USD"
        assert "token_proveedor" not in first.text
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.pago WHERE suscripcion_id IN "
                    "(SELECT suscripcion_id FROM public.suscripcion WHERE usuario_id=:id)"
                ),
                {"id": user_id},
            )
            == 1
        )
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
            )
            == "VENCIDA"
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_no_payment_provider_rejects_subscription_checkout(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        payment_provider="NONE",
    )
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await _start_checkout(client, csrf)

        assert response.status_code == 503
        assert response.json()["error"]["code"] == "PAYMENT_PROVIDER_NOT_CONFIGURED"
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.pago p "
                    "JOIN public.suscripcion s USING(suscripcion_id) "
                    "WHERE s.usuario_id=:id"
                ),
                {"id": user_id},
            )
            == 0
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_signed_webhook_activates_once_and_duplicate_event_is_replay_safe(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    app_ref = {}

    def capture_app(app):
        app_ref["app"] = app

    try:
        async with api_client(settings, configure=capture_app) as client:
            csrf = await _login(client, email)
            await _add_card(client, csrf, pan="4242424242424242", cvc="123")
            await _due_subscription(db_session, user_id)
            checkout = await _start_checkout(client, csrf)
            payment_id = checkout.json()["id"]
            event = {
                "event_id": str(uuid4()),
                "type": "payment.succeeded",
                "payment_id": payment_id,
                "amount": "29.00",
                "currency": "USD",
            }
            body = json.dumps(event, separators=(",", ":")).encode()
            gateway = app_ref["app"].state.payment_gateway
            signature = gateway.sign_webhook(body)
            headers = {"X-SAFE-Mock-Signature": signature, "Content-Type": "application/json"}
            applied = await client.post(
                "/api/v1/webhooks/payments/SAFE_MOCK", content=body, headers=headers
            )
            duplicate = await client.post(
                "/api/v1/webhooks/payments/SAFE_MOCK", content=body, headers=headers
            )
            changed_event = {**event, "amount": "28.99"}
            changed_body = json.dumps(changed_event, separators=(",", ":")).encode()
            reused_id = await client.post(
                "/api/v1/webhooks/payments/SAFE_MOCK",
                content=changed_body,
                headers={"X-SAFE-Mock-Signature": gateway.sign_webhook(changed_body)},
            )

        assert checkout.status_code == 201, checkout.text
        assert applied.status_code == 200, applied.text
        assert applied.json()["duplicate"] is False
        assert duplicate.status_code == 200, duplicate.text
        assert duplicate.json()["duplicate"] is True
        assert reused_id.status_code == 409
        assert reused_id.json()["error"]["code"] == "WEBHOOK_EVENT_ID_REUSED"
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
            )
            == "ACTIVA"
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.suscripcion WHERE usuario_id=:id "
                    "AND estado='ACTIVA'"
                ),
                {"id": user_id},
            )
            == 1
        )
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.pago WHERE pago_id=:id AND estado='APROBADO'"),
                {"id": payment_id},
            )
            == 1
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_webhook_rejects_invalid_signature_and_failure_never_activates(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    app_ref = {}

    def capture_app(app):
        app_ref["app"] = app

    try:
        async with api_client(settings, configure=capture_app) as client:
            csrf = await _login(client, email)
            await _add_card(client, csrf, pan="4242424242424242", cvc="123")
            await _due_subscription(db_session, user_id)
            checkout = await _start_checkout(client, csrf)
            event = {
                "event_id": str(uuid4()),
                "type": "payment.failed",
                "payment_id": checkout.json()["id"],
                "amount": "29.00",
                "currency": "USD",
            }
            body = json.dumps(event, separators=(",", ":")).encode()
            gateway = app_ref["app"].state.payment_gateway
            invalid = await client.post(
                "/api/v1/webhooks/payments/SAFE_MOCK",
                content=body,
                headers={"X-SAFE-Mock-Signature": "0" * 64},
            )
            failed = await client.post(
                "/api/v1/webhooks/payments/SAFE_MOCK",
                content=body,
                headers={"X-SAFE-Mock-Signature": gateway.sign_webhook(body)},
            )

        assert checkout.status_code == 201
        assert invalid.status_code == 401
        assert failed.status_code == 200, failed.text
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.pago WHERE pago_id=:id"),
                {"id": checkout.json()["id"]},
            )
            == "RECHAZADO"
        )
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
            )
            == "VENCIDA"
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_signed_success_cannot_activate_after_subscription_state_changes(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    app_ref = {}

    def capture_app(app):
        app_ref["app"] = app

    try:
        async with api_client(settings, configure=capture_app) as client:
            csrf = await _login(client, email)
            await _add_card(client, csrf, pan="4242424242424242", cvc="123")
            await _due_subscription(db_session, user_id)
            checkout = await _start_checkout(client, csrf)
            await db_session.execute(
                text(
                    "UPDATE public.suscripcion SET estado='PRUEBA',fecha_fin=CURRENT_DATE+2 "
                    "WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
            await db_session.commit()
            event = {
                "event_id": str(uuid4()),
                "type": "payment.succeeded",
                "payment_id": checkout.json()["id"],
                "amount": "29.00",
                "currency": "USD",
            }
            body = json.dumps(event, separators=(",", ":")).encode()
            signature = app_ref["app"].state.payment_gateway.sign_webhook(body)
            rejected = await client.post(
                "/api/v1/webhooks/payments/SAFE_MOCK",
                content=body,
                headers={"X-SAFE-Mock-Signature": signature},
            )

        assert rejected.status_code == 409
        assert rejected.json()["error"]["code"] == "SUBSCRIPTION_STATE_CHANGED"
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
            )
            == "PRUEBA"
        )
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.pago WHERE pago_id=:id"),
                {"id": checkout.json()["id"]},
            )
            == "PENDIENTE"
        )
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.evento_pago_mock WHERE pago_id=:id"),
                {"id": checkout.json()["id"]},
            )
            == 0
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_checkout_rejects_ineligible_accounts_and_untrusted_price_fields(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    collaborator_id, collaborator_email = await create_user(db_session, role_code="COLABORADOR")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            unauthenticated = await _start_checkout(client, "")
            csrf = await _login(client, email)
            await _due_subscription(db_session, user_id)
            missing_csrf = await client.post(
                "/api/v1/me/subscription/checkout-intents",
                json={"plan_code": "ESENCIAL"},
                headers={"Idempotency-Key": str(uuid4())},
            )
            no_card = await _start_checkout(client, csrf)
            extra_price = await client.post(
                "/api/v1/me/subscription/checkout-intents",
                json={"plan_code": "ESENCIAL", "monto": "0.01"},
                headers={"X-CSRF-Token": csrf, "Idempotency-Key": str(uuid4())},
            )
            await _add_card(client, csrf, pan="4242424242424242", cvc="123")
            await db_session.execute(
                text(
                    "UPDATE public.suscripcion SET estado='PRUEBA',fecha_fin=CURRENT_DATE+2,"
                    "proxima_renovacion=CURRENT_DATE+3 WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
            await db_session.commit()
            not_due = await _start_checkout(client, csrf)
            collaborator_csrf = await _login(client, collaborator_email)
            wrong_role = await _start_checkout(client, collaborator_csrf)

        assert unauthenticated.status_code == 401
        assert missing_csrf.status_code == 403
        assert no_card.status_code == 409
        assert no_card.json()["error"]["code"] == "PAYMENT_METHOD_REQUIRED"
        assert extra_price.status_code == 422
        assert not_due.status_code == 409
        assert not_due.json()["error"]["code"] == "CHECKOUT_NOT_DUE"
        assert wrong_role.status_code == 403
        assert wrong_role.status_code == 403
    finally:
        await _cleanup(db_session, user_id)
        await _cleanup(db_session, collaborator_id)
