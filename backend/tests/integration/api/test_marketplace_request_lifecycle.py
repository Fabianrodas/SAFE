"""Marketplace cancellations and response expiry preserve payment and slot invariants."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
import pytest_asyncio
from alembic import command
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.marketplace.lifecycle import expire_overdue_marketplace_requests
from tests.conftest import alembic_config
from tests.integration.api.test_collaborator_responses import _prepared_responses
from tests.integration.api.test_marketplace_payments import (
    _checkout,
    _prepared_paid_marketplace,
    _simulate,
)
from tests.integration.api.test_marketplace_reservations import (
    _create as _create_reservation,
)
from tests.integration.api.test_payment_methods import _add_card


@pytest_asyncio.fixture
async def marketplace_lifecycle(
    migrated_database: str, db_session: AsyncSession
) -> AsyncIterator[dict[str, object]]:
    async with _prepared_responses(migrated_database, db_session) as fixture:
        yield fixture


@pytest.mark.asyncio
async def test_company_cancellation_refunds_safe_mock_once(
    marketplace_lifecycle: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = marketplace_lifecycle
    request_id = fixture["accepted_request"]
    client = fixture["company_client"]
    response = await client.post(
        f"/api/v1/marketplace/requests/{request_id}/cancel",
        json={"motivo": "La empresa ya no requiere el servicio."},
        headers={"X-CSRF-Token": str(fixture["company_csrf"])},
    )
    assert response.status_code == 200, response.text
    assert response.json()["estado"] == "CANCELADA"
    assert response.json()["pago"]["estado"] == "REEMBOLSADO"

    repeated = await client.post(
        f"/api/v1/marketplace/requests/{request_id}/cancel",
        json={"motivo": "La empresa ya no requiere el servicio."},
        headers={"X-CSRF-Token": str(fixture["company_csrf"])},
    )
    assert repeated.status_code == 409
    persisted = (
        (
            await db_session.execute(
                text(
                    "SELECT request.estado,payment.estado AS payment_state,"
                    "count(event.proveedor_evento_id) AS refunds "
                    "FROM public.solicitud_contacto request "
                    "JOIN public.pago payment USING (solicitud_contacto_id) "
                    "LEFT JOIN public.evento_pago_mock event USING (pago_id) "
                    "WHERE request.solicitud_contacto_id=:id "
                    "GROUP BY request.estado,payment.estado"
                ),
                {"id": UUID(str(request_id))},
            )
        )
        .mappings()
        .one()
    )
    assert persisted["estado"] == "CANCELADA"
    assert persisted["payment_state"] == "REEMBOLSADO"
    assert persisted["refunds"] == 1


@pytest.mark.asyncio
async def test_collaborator_cancellation_after_contact_release_keeps_payment_and_contact_visible(
    marketplace_lifecycle: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = marketplace_lifecycle
    request_id = fixture["accepted_request"]
    collaborator = fixture["client"]
    accepted = await collaborator.post(
        f"/api/v1/collaborators/me/requests/{request_id}/accept",
        json={"enlace_reunion": "https://meet.example/safe-session"},
        headers={"X-CSRF-Token": str(fixture["csrf"])},
    )
    assert accepted.status_code == 200, accepted.text

    cancelled = await collaborator.post(
        f"/api/v1/collaborators/me/requests/{request_id}/cancel",
        json={"motivo": "No podré atender en la fecha acordada."},
        headers={"X-CSRF-Token": str(fixture["csrf"])},
    )
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["estado"] == "CANCELADA"
    assert cancelled.json()["cita"]["estado"] == "CANCELADA"
    assert cancelled.json()["empresa"]["contacto"] is not None
    response_time = await db_session.scalar(
        text(
            "SELECT fecha_respuesta FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"
        ),
        {"id": UUID(str(request_id))},
    )
    assert response_time is not None

    company_view = await fixture["company_client"].get(f"/api/v1/marketplace/requests/{request_id}")
    assert company_view.status_code == 200, company_view.text
    assert company_view.json()["estado"] == "CANCELADA"
    assert company_view.json()["cita"]["estado"] == "CANCELADA"
    assert company_view.json()["contacto_profesional"] is not None


@pytest.mark.asyncio
async def test_expired_paid_request_is_refunded_once_when_request_list_is_opened(
    marketplace_lifecycle: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = marketplace_lifecycle
    request_id = fixture["accepted_request"]
    await db_session.execute(
        text(
            "UPDATE public.solicitud_contacto SET respuesta_expira_at=:expired "
            "WHERE solicitud_contacto_id=:id"
        ),
        {"expired": datetime.now(UTC), "id": request_id},
    )
    expired_count = await expire_overdue_marketplace_requests(
        db_session, environment="local", now=datetime.now(UTC)
    )
    assert expired_count == 1
    await db_session.commit()

    response = await fixture["company_client"].get("/api/v1/marketplace/requests")
    assert response.status_code == 200, response.text
    request = next(item for item in response.json()["items"] if item["id"] == str(request_id))
    assert request["estado"] == "CADUCADA"
    assert request["pago"]["estado"] == "REEMBOLSADO"
    assert request["fecha_respuesta"] is not None

    again = await fixture["client"].get("/api/v1/collaborators/me/requests")
    assert again.status_code == 200, again.text
    same = next(item for item in again.json()["items"] if item["id"] == str(request_id))
    assert same["estado"] == "CADUCADA"


@pytest.mark.asyncio
async def test_reschedule_requires_the_other_party_and_updates_the_shared_appointment(
    marketplace_lifecycle: dict[str, object],
) -> None:
    fixture = marketplace_lifecycle
    request_id = fixture["accepted_request"]
    collaborator = fixture["client"]
    company = fixture["company_client"]
    accepted = await collaborator.post(
        f"/api/v1/collaborators/me/requests/{request_id}/accept",
        json={"enlace_reunion": "https://meet.example/safe-session"},
        headers={"X-CSRF-Token": str(fixture["csrf"])},
    )
    assert accepted.status_code == 200, accepted.text

    local_start = f"{fixture['booking_date'].isoformat()}T11:00:00"
    proposal = await company.post(
        f"/api/v1/marketplace/requests/{request_id}/reschedule",
        json={"fecha_local": local_start, "motivo": "Necesitamos mover la reunión."},
        headers={"X-CSRF-Token": str(fixture["company_csrf"])},
    )
    assert proposal.status_code == 201, proposal.text
    proposal_data = proposal.json()
    assert proposal_data["estado"] == "PENDIENTE"

    own_response = await company.post(
        f"/api/v1/marketplace/requests/{request_id}/reschedule/{proposal_data['id']}/respond",
        json={"aceptar": True},
        headers={"X-CSRF-Token": str(fixture["company_csrf"])},
    )
    assert own_response.status_code == 409

    response = await collaborator.post(
        f"/api/v1/collaborators/me/requests/{request_id}/reschedule/{proposal_data['id']}/respond",
        json={"aceptar": True},
        headers={"X-CSRF-Token": str(fixture["csrf"])},
    )
    assert response.status_code == 200, response.text
    assert response.json()["estado"] == "ACEPTADA"

    company_view = await company.get(f"/api/v1/marketplace/requests/{request_id}")
    assert company_view.status_code == 200, company_view.text
    appointment = company_view.json()["cita"]
    timezone = ZoneInfo(appointment["zona_horaria"])
    assert datetime.fromisoformat(appointment["fecha_inicio"]).astimezone(timezone).hour == 11
    assert datetime.fromisoformat(appointment["fecha_fin"]).astimezone(timezone).hour == 12


@pytest.mark.asyncio
async def test_late_payment_after_company_cancellation_is_refunded_once_and_stays_closed(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        await _add_card(fixture["client"], str(fixture["csrf"]), pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(fixture["client"], fixture)
        request_id = reservation.json()["id"]
        checkout = await _checkout(fixture["client"], str(fixture["csrf"]), request_id)
        payment_id = checkout.json()["pago"]["id"]

        cancelled = await fixture["client"].post(
            f"/api/v1/marketplace/requests/{request_id}/cancel",
            json={"motivo": "La empresa ya no necesita esta asesoría."},
            headers={"X-CSRF-Token": str(fixture["csrf"])},
        )
        assert cancelled.status_code == 200, cancelled.text
        assert cancelled.json()["estado"] == "CANCELADA"
        assert cancelled.json()["pago"]["estado"] == "PENDIENTE"

        late_payment = await _simulate(
            fixture["client"], str(fixture["csrf"]), payment_id, "payment.succeeded"
        )
        assert late_payment.status_code == 200, late_payment.text
        assert late_payment.json()["solicitud_estado"] == "CANCELADA"
        assert late_payment.json()["pago"]["estado"] == "REEMBOLSADO"

        replay = await _simulate(
            fixture["client"], str(fixture["csrf"]), payment_id, "payment.succeeded"
        )
        assert replay.status_code == 200, replay.text
        assert replay.json()["solicitud_estado"] == "CANCELADA"
        assert replay.json()["pago"]["estado"] == "REEMBOLSADO"
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.evento_pago_mock "
                    "WHERE pago_id=:payment AND tipo_evento='payment.refunded'"
                ),
                {"payment": UUID(payment_id)},
            )
            == 1
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.solicitud_contacto "
                    "WHERE solicitud_contacto_id=:id AND estado='CANCELADA' "
                    "AND contacto_liberado_at IS NULL"
                ),
                {"id": UUID(request_id)},
            )
            == 1
        )
        refund_message = await db_session.scalar(
            text("SELECT mensaje_proveedor FROM public.pago WHERE pago_id=:payment"),
            {"payment": UUID(payment_id)},
        )
        assert "canceló" in refund_message


@pytest.mark.asyncio
async def test_lifecycle_migration_downgrade_maps_cancelled_and_expired_requests(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_responses(migrated_database, db_session) as fixture:
        cancelled_id = UUID(str(fixture["accepted_request"]))
        expired_id = UUID(str(fixture["rejected_request"]))
        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET estado='CANCELADA',"
                "motivo_cancelacion='La empresa ya no necesita el servicio.',"
                "cancelada_en=clock_timestamp() WHERE solicitud_contacto_id=:id"
            ),
            {"id": cancelled_id},
        )
        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET estado='CADUCADA',"
                "caducada_en=clock_timestamp() WHERE solicitud_contacto_id=:id"
            ),
            {"id": expired_id},
        )
        await db_session.commit()

        config = alembic_config(migrated_database)
        try:
            command.downgrade(config, "0041_booking_snapshots")
            legacy_rows = (
                (
                    await db_session.execute(
                        text(
                            "SELECT solicitud_contacto_id,estado,motivo_rechazo "
                            "FROM public.solicitud_contacto "
                            "WHERE solicitud_contacto_id=ANY(:ids)"
                        ),
                        {"ids": [cancelled_id, expired_id]},
                    )
                )
                .mappings()
                .all()
            )
            by_id = {row["solicitud_contacto_id"]: row for row in legacy_rows}
            assert by_id[cancelled_id]["estado"] == "RECHAZADA"
            assert by_id[cancelled_id]["motivo_rechazo"] == (
                "La empresa ya no necesita el servicio."
            )
            assert by_id[expired_id]["estado"] == "RECHAZADA"
            assert by_id[expired_id]["motivo_rechazo"] == (
                "La solicitud venció sin recibir respuesta dentro del plazo."
            )
        finally:
            await db_session.commit()
            command.upgrade(config, "head")
