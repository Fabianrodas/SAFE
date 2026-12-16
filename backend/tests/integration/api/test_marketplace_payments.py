"""Marketplace payment intents use server quotes and signed confirmations."""

import asyncio
import json
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import _cleanup_registration, _login
from tests.integration.api.test_financial_drafts import _register_company
from tests.integration.api.test_marketplace_reservations import (
    _create as _create_reservation,
)
from tests.integration.api.test_marketplace_reservations import _payload as _reservation_payload
from tests.integration.api.test_marketplace_reservations import (
    _prepared_marketplace,
)
from tests.integration.api.test_payment_methods import _add_card


@asynccontextmanager
async def _prepared_paid_marketplace(
    migrated_database: str,
    db_session: AsyncSession,
    *,
    configure=None,
):
    async with _prepared_marketplace(migrated_database, db_session, configure=configure) as fixture:
        try:
            yield fixture
        finally:
            await db_session.rollback()
            await db_session.execute(
                text(
                    "DELETE FROM public.pago WHERE solicitud_contacto_id IN "
                    "(SELECT solicitud_contacto_id FROM public.solicitud_contacto "
                    "WHERE empresa_id=:company)"
                ),
                {"company": UUID(str(fixture["company_id"]))},
            )
            await db_session.execute(
                text("DELETE FROM public.metodo_pago WHERE usuario_id=:user"),
                {"user": UUID(str(fixture["requester_id"]))},
            )
            await db_session.commit()


async def _checkout(client, csrf: str, request_id: str, key: str | None = None, body=None):
    return await client.post(
        f"/api/v1/marketplace/requests/{request_id}/checkout-intents",
        json={} if body is None else body,
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": key or str(uuid4())},
    )


async def _simulate(client, csrf: str, payment_id: str, event_type: str):
    return await client.post(
        f"/api/v1/me/mock-marketplace-payments/{payment_id}/events",
        json={"type": event_type},
        headers={"X-CSRF-Token": csrf},
    )


@pytest.mark.asyncio
async def test_marketplace_payment_is_decimal_server_priced_and_signed_event_sends_once(
    migrated_database: str, db_session: AsyncSession
) -> None:
    app_ref: dict[str, FastAPI] = {}

    def capture_app(app: FastAPI) -> None:
        app_ref["app"] = app

    async with _prepared_paid_marketplace(
        migrated_database, db_session, configure=capture_app
    ) as fixture:
        client = fixture["client"]
        await _add_card(client, str(fixture["csrf"]), pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        assert reservation.status_code == 201, reservation.text
        request_id = reservation.json()["id"]
        first = await _checkout(client, str(fixture["csrf"]), request_id)
        replay = await _checkout(
            client,
            str(fixture["csrf"]),
            request_id,
            key=first.request.headers.get("Idempotency-Key"),
        )

        assert first.status_code == 201, first.text
        assert replay.status_code == 200, replay.text
        assert first.json()["pago"]["monto"] == "67.25"
        assert first.json()["pago"]["moneda"] == "USD"
        assert first.json()["pago"]["comision_porcentaje"] == "10.00"
        assert first.json()["pago"]["comision"] == "6.73"
        assert first.json()["pago"]["neto_profesional"] == "60.52"
        assert first.json()["pago"]["estado"] == "PENDIENTE"
        assert first.json()["solicitud_estado"] == "PENDIENTE_PAGO"
        assert first.json()["hold_vigente"] is True
        assert first.json()["simulacion_permitida"] is True
        persisted = (
            (
                await db_session.execute(
                    text(
                        "SELECT monto,comision_porcentaje,comision,neto_profesional,estado "
                        "FROM public.pago WHERE pago_id=:id"
                    ),
                    {"id": UUID(first.json()["pago"]["id"])},
                )
            )
            .mappings()
            .one()
        )
        assert str(persisted["monto"]) == "67.25"
        assert str(persisted["comision_porcentaje"]) == "10.00"
        assert str(persisted["comision"]) == "6.73"
        assert str(persisted["neto_profesional"]) == "60.52"

        event = {
            "event_id": f"marketplace-{uuid4().hex}",
            "type": "payment.succeeded",
            "payment_id": first.json()["pago"]["id"],
            "amount": "67.25",
            "currency": "USD",
        }
        body = json.dumps(event, separators=(",", ":")).encode()
        gateway = app_ref["app"].state.payment_gateway
        bad_amount_event = {
            **event,
            "event_id": f"marketplace-wrong-amount-{uuid4().hex}",
            "amount": "67.24",
        }
        bad_amount_body = json.dumps(bad_amount_event, separators=(",", ":")).encode()
        wrong_amount = await client.post(
            "/api/v1/webhooks/payments/SAFE_MOCK",
            content=bad_amount_body,
            headers={"X-SAFE-Mock-Signature": gateway.sign_webhook(bad_amount_body)},
        )
        invalid_signature = await client.post(
            "/api/v1/webhooks/payments/SAFE_MOCK",
            content=body,
            headers={"X-SAFE-Mock-Signature": "0" * 64},
        )
        signed_headers = {
            "X-SAFE-Mock-Signature": gateway.sign_webhook(body),
            "Content-Type": "application/json",
        }
        confirmation = await client.post(
            "/api/v1/webhooks/payments/SAFE_MOCK", content=body, headers=signed_headers
        )
        duplicate = await client.post(
            "/api/v1/webhooks/payments/SAFE_MOCK", content=body, headers=signed_headers
        )
        reused_event = {**event, "amount": "67.24"}
        reused_body = json.dumps(reused_event, separators=(",", ":")).encode()
        reused = await client.post(
            "/api/v1/webhooks/payments/SAFE_MOCK",
            content=reused_body,
            headers={"X-SAFE-Mock-Signature": gateway.sign_webhook(reused_body)},
        )
        status = await client.get(f"/api/v1/marketplace/requests/{request_id}/payment-status")
        assert confirmation.status_code == 200, confirmation.text
        assert confirmation.json()["duplicate"] is False
        assert wrong_amount.status_code == 409
        assert wrong_amount.json()["error"]["code"] == "PAYMENT_AMOUNT_MISMATCH"
        assert invalid_signature.status_code == 401
        assert duplicate.status_code == 200
        assert duplicate.json()["duplicate"] is True
        assert reused.status_code == 409
        assert reused.json()["error"]["code"] == "WEBHOOK_EVENT_ID_REUSED"
        assert status.status_code == 200, status.text
        assert status.json()["solicitud_estado"] == "ENVIADA"
        assert status.json()["pago"]["estado"] == "APROBADO"
        assert status.json()["pago"]["contacto_liberado_at"] is None
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.evento_pago_mock WHERE pago_id=:id"),
                {"id": UUID(first.json()["pago"]["id"])},
            )
            == 1
        )


@pytest.mark.asyncio
async def test_paid_request_keeps_its_slot_reserved_until_the_collaborator_responds(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        second_user_id, second_email = await create_company_user(db_session)
        second_company_id: str | None = None
        settings = Settings(_env_file=None, database_url=migrated_database)
        try:
            async with api_client(settings) as second_client:
                second_company_id, second_csrf = await _register_company(
                    db_session, second_client, second_email
                )
                await _add_card(
                    fixture["client"], str(fixture["csrf"]), pan="4242424242424242", cvc="123"
                )
                await _add_card(second_client, second_csrf, pan="4242424242424242", cvc="123")
                first = await _create_reservation(fixture["client"], fixture)
                first_checkout = await _checkout(
                    fixture["client"], str(fixture["csrf"]), first.json()["id"]
                )
                payment = await _simulate(
                    fixture["client"],
                    str(fixture["csrf"]),
                    first_checkout.json()["pago"]["id"],
                    "payment.succeeded",
                )
                assert payment.status_code == 200, payment.text
                assert payment.json()["solicitud_estado"] == "ENVIADA"

                availability = await second_client.get(
                    f"/api/v1/marketplace/professionals/{fixture['professional_id']}/availability",
                    params={
                        "service_id": str(fixture["service_id"]),
                        "fecha_desde": fixture["booking_date"].isoformat(),
                        "dias": 1,
                    },
                )
                assert availability.status_code == 200, availability.text
                assert availability.json()["dias"][0]["slots"][0]["ocupado"] is True

                second_fixture = {**fixture, "csrf": second_csrf}
                second = await _create_reservation(
                    second_client,
                    second_fixture,
                    payload=_reservation_payload(
                        fixture, description="Otra empresa, mismo horario"
                    ),
                )
                assert second.status_code == 409, second.text
                assert second.json()["error"]["code"] == "MARKETPLACE_SLOT_UNAVAILABLE"
        finally:
            await db_session.rollback()
            await db_session.execute(
                text("DELETE FROM public.metodo_pago WHERE usuario_id=:user"),
                {"user": second_user_id},
            )
            await db_session.commit()
            await _cleanup_registration(db_session, second_user_id, second_company_id)


@pytest.mark.asyncio
async def test_late_payment_racing_a_new_reservation_cannot_take_the_slot(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        second_user_id, second_email = await create_company_user(db_session)
        second_company_id: str | None = None
        settings = Settings(_env_file=None, database_url=migrated_database)
        try:
            async with api_client(settings) as second_client:
                second_company_id, second_csrf = await _register_company(
                    db_session, second_client, second_email
                )
                await _add_card(
                    fixture["client"], str(fixture["csrf"]), pan="4242424242424242", cvc="123"
                )
                await _add_card(second_client, second_csrf, pan="4242424242424242", cvc="123")
                original = await _create_reservation(fixture["client"], fixture)
                checkout = await _checkout(
                    fixture["client"], str(fixture["csrf"]), original.json()["id"]
                )
                payment_id = checkout.json()["pago"]["id"]
                await db_session.execute(
                    text(
                        "UPDATE public.solicitud_contacto SET "
                        "created_at=clock_timestamp()-interval '2 minutes', "
                        "hold_expira_at=clock_timestamp()-interval '1 second' "
                        "WHERE solicitud_contacto_id=:id"
                    ),
                    {"id": UUID(original.json()["id"])},
                )
                await db_session.commit()

                second_fixture = {**fixture, "csrf": second_csrf}
                late_payment, new_reservation = await asyncio.gather(
                    _simulate(
                        fixture["client"], str(fixture["csrf"]), payment_id, "payment.succeeded"
                    ),
                    _create_reservation(
                        second_client,
                        second_fixture,
                        payload=_reservation_payload(
                            fixture, description="Reserva posterior a la retención vencida"
                        ),
                    ),
                )

                assert late_payment.status_code == 200, late_payment.text
                assert late_payment.json()["pago"]["estado"] == "REEMBOLSADO"
                assert new_reservation.status_code == 201, new_reservation.text
                assert new_reservation.json()["id"] != original.json()["id"]
                active_slots = await db_session.scalar(
                    text(
                        "SELECT count(*) FROM public.solicitud_contacto request "
                        "WHERE request.colaborador_id=:id AND ("
                        "(request.estado='PENDIENTE_PAGO' "
                        "AND request.hold_expira_at>clock_timestamp()) OR "
                        "(request.estado IN ('ENVIADA','ACEPTADA') AND EXISTS ("
                        "SELECT 1 FROM public.pago payment "
                        "WHERE payment.solicitud_contacto_id=request.solicitud_contacto_id "
                        "AND payment.tipo_pago='CONTACTO_PROFESIONAL' "
                        "AND payment.estado='APROBADO')))"
                    ),
                    {"id": fixture["professional_id"]},
                )
                assert active_slots == 1
        finally:
            await db_session.rollback()
            await db_session.execute(
                text("DELETE FROM public.metodo_pago WHERE usuario_id=:user"),
                {"user": second_user_id},
            )
            await db_session.commit()
            await _cleanup_registration(db_session, second_user_id, second_company_id)


@pytest.mark.asyncio
async def test_failed_marketplace_payment_can_retry_without_duplicate_pending_intents(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        await _add_card(client, str(fixture["csrf"]), pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        request_id = reservation.json()["id"]
        first = await _checkout(client, str(fixture["csrf"]), request_id)
        failed = await _simulate(
            client, str(fixture["csrf"]), first.json()["pago"]["id"], "payment.failed"
        )
        old_replay = await _checkout(
            client,
            str(fixture["csrf"]),
            request_id,
            key=first.request.headers.get("Idempotency-Key"),
        )
        retried = await _checkout(client, str(fixture["csrf"]), request_id)
        old_replay_after_retry = await _checkout(
            client,
            str(fixture["csrf"]),
            request_id,
            key=first.request.headers.get("Idempotency-Key"),
        )

        assert first.status_code == 201, first.text
        assert failed.status_code == 200, failed.text
        assert failed.json()["pago"]["estado"] == "RECHAZADO"
        assert old_replay.status_code == 200
        assert old_replay.json()["pago"]["id"] == first.json()["pago"]["id"]
        assert old_replay.json()["pago"]["estado"] == "RECHAZADO"
        assert retried.status_code == 201, retried.text
        assert retried.json()["pago"]["id"] != first.json()["pago"]["id"]
        assert old_replay_after_retry.status_code == 200
        assert old_replay_after_retry.json()["pago"]["id"] == first.json()["pago"]["id"]
        assert old_replay_after_retry.json()["pago"]["estado"] == "RECHAZADO"
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.pago WHERE solicitud_contacto_id=:request "
                    "AND estado='PENDIENTE'"
                ),
                {"request": UUID(request_id)},
            )
            == 1
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT estado FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"
                ),
                {"id": UUID(request_id)},
            )
            == "PENDIENTE_PAGO"
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.notificacion_colaborador "
                    "WHERE colaborador_id=:collaborator AND tipo='NEW_REQUEST'"
                ),
                {"collaborator": fixture["profiles"][0][2]},
            )
            == 0
        )


@pytest.mark.asyncio
async def test_expired_marketplace_hold_rejects_checkout_and_late_confirmation(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        await _add_card(client, str(fixture["csrf"]), pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        request_id = UUID(reservation.json()["id"])
        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET created_at=now()-interval '2 minutes', "
                "hold_expira_at=now()-interval '1 second' WHERE solicitud_contacto_id=:id"
            ),
            {"id": request_id},
        )
        await db_session.commit()
        expired_checkout = await _checkout(client, str(fixture["csrf"]), str(request_id))
        expired_status = await client.get(
            f"/api/v1/marketplace/requests/{request_id}/payment-status"
        )

        assert expired_checkout.status_code == 409
        assert expired_checkout.json()["error"]["code"] == "MARKETPLACE_HOLD_EXPIRED"
        assert expired_status.status_code == 200
        assert expired_status.json()["hold_vigente"] is False
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.pago WHERE solicitud_contacto_id=:id"),
                {"id": request_id},
            )
            == 0
        )

        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET created_at=now()-interval '2 minutes', "
                "hold_expira_at=now()+interval '8 minutes' WHERE solicitud_contacto_id=:id"
            ),
            {"id": request_id},
        )
        await db_session.commit()
        valid_checkout = await _checkout(client, str(fixture["csrf"]), str(request_id))
        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET hold_expira_at=now()-interval '1 second' "
                "WHERE solicitud_contacto_id=:id"
            ),
            {"id": request_id},
        )
        await db_session.commit()
        late_confirmation = await _simulate(
            client,
            str(fixture["csrf"]),
            valid_checkout.json()["pago"]["id"],
            "payment.succeeded",
        )
        current = await client.get(f"/api/v1/marketplace/requests/{request_id}/payment-status")
        assert valid_checkout.status_code == 201, valid_checkout.text
        assert late_confirmation.status_code == 200, late_confirmation.text
        assert late_confirmation.json()["pago"]["estado"] == "REEMBOLSADO"
        refund_events = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.evento_pago_mock "
                "WHERE pago_id=:id AND tipo_evento='payment.refunded'"
            ),
            {"id": UUID(valid_checkout.json()["pago"]["id"])},
        )
        assert refund_events == 1
        repeated_confirmation = await _simulate(
            client,
            str(fixture["csrf"]),
            valid_checkout.json()["pago"]["id"],
            "payment.succeeded",
        )
        assert repeated_confirmation.json()["pago"]["estado"] == "REEMBOLSADO"
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.evento_pago_mock "
                    "WHERE pago_id=:id AND tipo_evento='payment.refunded'"
                ),
                {"id": UUID(valid_checkout.json()["pago"]["id"])},
            )
            == 1
        )
        assert current.json()["solicitud_estado"] == "PENDIENTE_PAGO"
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.notificacion_colaborador "
                    "WHERE colaborador_id=:collaborator AND tipo='NEW_REQUEST'"
                ),
                {"collaborator": fixture["profiles"][0][2]},
            )
            == 0
        )


@pytest.mark.asyncio
async def test_marketplace_checkout_requires_default_card_and_rejects_untrusted_fields(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        reservation = await _create_reservation(client, fixture)
        request_id = reservation.json()["id"]
        no_card = await _checkout(client, str(fixture["csrf"]), request_id)
        extra_field = await _checkout(
            client,
            str(fixture["csrf"]),
            request_id,
            key=str(uuid4()),
            body={"monto": "0.01", "comision_porcentaje": "100"},
        )
        no_csrf = await client.post(
            f"/api/v1/marketplace/requests/{request_id}/checkout-intents",
            json={},
            headers={"Idempotency-Key": str(uuid4())},
        )

        assert no_card.status_code == 409
        assert no_card.json()["error"]["code"] == "PAYMENT_METHOD_REQUIRED"
        assert extra_field.status_code == 422
        assert no_csrf.status_code == 403
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.pago WHERE solicitud_contacto_id=:id"),
                {"id": UUID(request_id)},
            )
            == 0
        )


@pytest.mark.asyncio
async def test_concurrent_marketplace_checkout_is_idempotent_and_status_is_private(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        await _add_card(client, str(fixture["csrf"]), pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        request_id = reservation.json()["id"]
        key = str(uuid4())
        first, second = await asyncio.gather(
            _checkout(client, str(fixture["csrf"]), request_id, key),
            _checkout(client, str(fixture["csrf"]), request_id, key),
        )
        other_key = await _checkout(client, str(fixture["csrf"]), request_id)
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as anonymous_client:
            unauthenticated = await anonymous_client.get(
                f"/api/v1/marketplace/requests/{request_id}/payment-status"
            )

        assert first.status_code in (200, 201), first.text
        assert second.status_code in (200, 201), second.text
        assert {first.status_code, second.status_code} == {200, 201}
        assert first.json()["pago"]["id"] == second.json()["pago"]["id"]
        assert other_key.status_code == 409
        assert other_key.json()["error"]["code"] == "MARKETPLACE_PAYMENT_ALREADY_PENDING"
        assert unauthenticated.status_code == 401
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.pago WHERE solicitud_contacto_id=:id"),
                {"id": UUID(request_id)},
            )
            == 1
        )


@pytest.mark.asyncio
async def test_marketplace_payment_status_hides_other_company_requests(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        reservation = await _create_reservation(fixture["client"], fixture)
        request_id = reservation.json()["id"]
        foreign_user_id, foreign_email = await create_company_user(db_session)
        foreign_company_id: str | None = None
        settings = Settings(_env_file=None, database_url=migrated_database)
        try:
            async with api_client(settings) as foreign_client:
                foreign_company_id, _ = await _register_company(
                    db_session, foreign_client, foreign_email
                )
                hidden = await foreign_client.get(
                    f"/api/v1/marketplace/requests/{request_id}/payment-status"
                )
            assert hidden.status_code == 404
            assert hidden.json()["error"]["code"] == "MARKETPLACE_REQUEST_NOT_FOUND"
        finally:
            await _cleanup_registration(db_session, foreign_user_id, foreign_company_id)


@pytest.mark.asyncio
async def test_marketplace_checkout_rejects_non_company_role(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        reservation = await _create_reservation(fixture["client"], fixture)
        collaborator_id, email = await create_user(
            db_session, role_code="COLABORADOR", verified=True
        )
        settings = Settings(_env_file=None, database_url=migrated_database)
        try:
            async with api_client(settings) as client:
                csrf = await _login(client, email)
                response = await client.post(
                    f"/api/v1/marketplace/requests/{reservation.json()['id']}/checkout-intents",
                    json={},
                    headers={"X-CSRF-Token": csrf, "Idempotency-Key": str(uuid4())},
                )
            assert response.status_code == 403
            assert response.json()["error"]["code"] == "MARKETPLACE_FORBIDDEN"
        finally:
            await cleanup_user(db_session, collaborator_id)


@pytest.mark.asyncio
async def test_marketplace_reservation_is_not_held_when_no_payment_provider_is_enabled(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        fixture["app"].state.settings.environment = "staging"
        response = await _create_reservation(fixture["client"], fixture)

        assert response.status_code == 503
        assert response.json()["error"]["code"] == "PAYMENT_PROVIDER_NOT_CONFIGURED"
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.solicitud_contacto WHERE colaborador_id=:id"),
                {"id": fixture["professional_id"]},
            )
            == 0
        )
