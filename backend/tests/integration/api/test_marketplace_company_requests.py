"""Company request tracking is owner-scoped and releases contact only when allowed."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _login
from tests.integration.api.test_financial_drafts import _register_company
from tests.integration.api.test_marketplace_payments import (
    _checkout,
    _create_reservation,
    _prepared_paid_marketplace,
    _simulate,
)
from tests.integration.api.test_payment_methods import _add_card


@pytest.mark.asyncio
async def test_company_request_detail_hides_contact_until_release_and_shows_confirmed_appointment(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        csrf = str(fixture["csrf"])
        await _add_card(client, csrf, pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        request_id = reservation.json()["id"]
        checkout = await _checkout(client, csrf, request_id)
        approved = await _simulate(client, csrf, checkout.json()["pago"]["id"], "payment.succeeded")
        assert approved.status_code == 200, approved.text

        before_release = await client.get(f"/api/v1/marketplace/requests/{request_id}")
        assert before_release.status_code == 200, before_release.text
        assert before_release.json()["estado"] == "ENVIADA"
        assert before_release.json()["contacto_profesional"] is None
        assert before_release.json()["cita"] is None

        professional_user_id = await db_session.scalar(
            text("SELECT usuario_id FROM public.colaborador WHERE colaborador_id=:id"),
            {"id": fixture["professional_id"]},
        )
        professional_contact = await db_session.execute(
            text(
                "UPDATE public.usuario SET telefono='+593999123456' "
                "WHERE usuario_id=:id RETURNING correo,telefono"
            ),
            {"id": professional_user_id},
        )
        contact = professional_contact.mappings().one()
        interval = (
            (
                await db_session.execute(
                    text(
                        "UPDATE public.solicitud_contacto SET estado='CONTACTO_LIBERADO',"
                        "contacto_liberado_at=clock_timestamp() WHERE solicitud_contacto_id=:id "
                        "RETURNING fecha_slot_inicio,fecha_slot_fin"
                    ),
                    {"id": UUID(request_id)},
                )
            )
            .mappings()
            .one()
        )
        await db_session.execute(
            text(
                "INSERT INTO public.cita "
                "(cita_id,solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
                "modalidad,estado) VALUES (:id,:request,:professional,:start,:end,'VIRTUAL',"
                "'CONFIRMADA')"
            ),
            {
                "id": uuid4(),
                "request": UUID(request_id),
                "professional": fixture["professional_id"],
                "start": interval["fecha_slot_inicio"],
                "end": interval["fecha_slot_fin"],
            },
        )
        await db_session.commit()

        after_release = await client.get(f"/api/v1/marketplace/requests/{request_id}")
        assert after_release.status_code == 200, after_release.text
        assert after_release.json()["estado"] == "CONTACTO_LIBERADO"
        assert after_release.json()["contacto_liberado_at"] is not None
        assert after_release.json()["contacto_profesional"] == {
            "correo": contact["correo"],
            "telefono": "+593999123456",
        }
        assert after_release.json()["cita"]["estado"] == "CONFIRMADA"

        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET estado='FINALIZADA' "
                "WHERE solicitud_contacto_id=:id"
            ),
            {"id": UUID(request_id)},
        )
        await db_session.commit()
        historical = await client.get(f"/api/v1/marketplace/requests/{request_id}")
        assert historical.status_code == 200, historical.text
        assert (
            historical.json()["contacto_profesional"]
            == after_release.json()["contacto_profesional"]
        )
        assert historical.json()["cita"]["estado"] == "CONFIRMADA"


@pytest.mark.asyncio
async def test_company_request_list_filters_rejections_and_pagination(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        csrf = str(fixture["csrf"])
        await _add_card(client, csrf, pan="4242424242424242", cvc="123")
        reservation = await _create_reservation(client, fixture)
        request_id = UUID(reservation.json()["id"])
        checkout = await _checkout(client, csrf, str(request_id))
        paid = await _simulate(client, csrf, checkout.json()["pago"]["id"], "payment.succeeded")
        assert paid.status_code == 200, paid.text
        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET estado='RECHAZADA',"
                "motivo_rechazo='No puedo atender el horario' WHERE solicitud_contacto_id=:id"
            ),
            {"id": request_id},
        )
        await db_session.execute(
            text("UPDATE public.pago SET estado='REEMBOLSADO' WHERE solicitud_contacto_id=:id"),
            {"id": request_id},
        )
        await db_session.commit()

        filtered = await fixture["client"].get(
            "/api/v1/marketplace/requests?estado=RECHAZADA&page=1&page_size=1"
        )
        empty_page = await fixture["client"].get(
            "/api/v1/marketplace/requests?estado=RECHAZADA&page=2&page_size=1"
        )
        invalid_filter = await fixture["client"].get(
            "/api/v1/marketplace/requests?estado=NO_EXISTE"
        )

        assert filtered.status_code == 200, filtered.text
        assert filtered.json()["total"] == 1
        assert filtered.json()["items"][0]["estado"] == "RECHAZADA"
        assert filtered.json()["items"][0]["motivo_rechazo"] == "No puedo atender el horario"
        assert filtered.json()["items"][0]["pago"]["estado"] == "REEMBOLSADO"
        assert filtered.json()["items"][0]["contacto_profesional"] is None
        assert empty_page.json()["total"] == 1
        assert empty_page.json()["items"] == []
        assert invalid_filter.status_code == 422


@pytest.mark.asyncio
async def test_company_request_detail_is_private_and_requires_company_role(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        reservation = await _create_reservation(fixture["client"], fixture)
        request_id = reservation.json()["id"]
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as anonymous_client:
            anonymous = await anonymous_client.get(f"/api/v1/marketplace/requests/{request_id}")

        foreign_user_id, foreign_email = await create_company_user(db_session)
        foreign_company_id: str | None = None
        try:
            async with api_client(settings) as foreign_client:
                foreign_company_id, _ = await _register_company(
                    db_session, foreign_client, foreign_email
                )
                await _login(foreign_client, foreign_email)
                foreign = await foreign_client.get(f"/api/v1/marketplace/requests/{request_id}")
            assert anonymous.status_code == 401
            assert foreign.status_code == 404
            assert foreign.json()["error"]["code"] == "MARKETPLACE_REQUEST_NOT_FOUND"
        finally:
            from tests.integration.api.test_company_registration import _cleanup_registration

            await _cleanup_registration(db_session, foreign_user_id, foreign_company_id)


@pytest.mark.asyncio
async def test_company_requests_tolerate_rows_without_hold_or_preferred_slot(
    migrated_database: str, db_session: AsyncSession
) -> None:
    """PROD-17: la DB permite NULL en ventana/fecha/hora/monto (flujos del colaborador y
    datos heredados). Una sola fila así no debe tumbar el listado con 500."""
    async with _prepared_paid_marketplace(migrated_database, db_session) as fixture:
        legacy_id = uuid4()
        await db_session.execute(
            text(
                "INSERT INTO public.solicitud_contacto "
                "(solicitud_contacto_id,empresa_id,colaborador_id,servicio_id,descripcion,estado) "
                "VALUES (:id,:company,:collaborator,:service,'Solicitud heredada','ENVIADA')"
            ),
            {
                "id": legacy_id,
                "company": UUID(str(fixture["company_id"])),
                "collaborator": fixture["professional_id"],
                "service": fixture["service_id"],
            },
        )
        await db_session.commit()

        listing = await fixture["client"].get("/api/v1/marketplace/requests?page=1&page_size=10")
        detail = await fixture["client"].get(f"/api/v1/marketplace/requests/{legacy_id}")

        assert listing.status_code == 200, listing.text
        item = next(i for i in listing.json()["items"] if i["id"] == str(legacy_id))
        assert item["hold_expira_at"] is None
        assert item["hold_vigente"] is False
        assert item["fecha_preferida"] is None
        assert item["hora_preferida"] is None
        assert item["monto_cotizado"] is None
        assert detail.status_code == 200, detail.text
        assert detail.json()["estado"] == "ENVIADA"
