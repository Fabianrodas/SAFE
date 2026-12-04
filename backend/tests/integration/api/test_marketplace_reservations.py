"""Reservation intent creation is server-priced, slot-safe and idempotent."""

import asyncio
from collections.abc import Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import _login
from tests.integration.api.test_financial_drafts import _register_company
from tests.integration.api.test_marketplace_search import (
    _cleanup_marketplace,
    _create_professional,
)


@asynccontextmanager
async def _prepared_marketplace(
    migrated_database: str,
    db_session: AsyncSession,
    *,
    configure: Callable[[FastAPI], None] | None = None,
):
    requester_id, email = await create_company_user(db_session)
    company_id: str | None = None
    profiles: list[tuple[UUID, UUID, UUID, UUID]] = []
    settings = Settings(_env_file=None, database_url=migrated_database)
    app_ref: dict[str, FastAPI] = {}

    def configure_app(app: FastAPI) -> None:
        app_ref["app"] = app
        if configure is not None:
            configure(app)

    async with api_client(settings, configure=configure_app) as client:
        try:
            company_id, csrf = await _register_company(db_session, client, email)
            profile = await _create_professional(
                db_session,
                names=("Reserva", "Prueba"),
                specialty_code="TRIBUTARIO",
                rate=45,
                profession="Contadora",
                active_service=True,
            )
            profiles.append(profile)
            professional_id = profile[2]
            service_id = await db_session.scalar(
                text(
                    "SELECT servicio_id FROM public.servicio_profesional "
                    "WHERE colaborador_id=:id AND activo LIMIT 1"
                ),
                {"id": professional_id},
            )
            timezone_name = await db_session.scalar(
                text("SELECT zona_horaria FROM public.colaborador WHERE colaborador_id=:id"),
                {"id": professional_id},
            )
            assert service_id is not None
            timezone = ZoneInfo(timezone_name or "America/Guayaquil")
            booking_date = datetime.now(UTC).astimezone(timezone).date() + timedelta(days=1)
            await db_session.execute(
                text(
                    "UPDATE public.servicio_profesional SET tarifa_referencial=67.25 "
                    "WHERE servicio_id=:id"
                ),
                {"id": service_id},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.horario_disponibilidad "
                    "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad,activo) "
                    "VALUES (:id,:weekday,'09:00','12:00','VIRTUAL',true)"
                ),
                {"id": professional_id, "weekday": booking_date.isoweekday()},
            )
            await db_session.commit()
            yield {
                "client": client,
                "csrf": csrf,
                "company_id": company_id,
                "requester_id": requester_id,
                "professional_id": professional_id,
                "service_id": service_id,
                "booking_date": booking_date,
                "profiles": profiles,
                "app": app_ref["app"],
            }
        finally:
            await db_session.rollback()
            await _cleanup_marketplace(db_session, requester_id, company_id, profiles)


def _payload(fixture: dict[str, object], *, description: str = "Necesito asesoría") -> dict:
    return {
        "servicio_id": str(fixture["service_id"]),
        "fecha_preferida": fixture["booking_date"].isoformat(),
        "hora_preferida": "09:00",
        "descripcion": description,
    }


def _headers(fixture: dict[str, object], key: UUID | None = None) -> dict[str, str]:
    return {
        "X-CSRF-Token": str(fixture["csrf"]),
        "Idempotency-Key": str(key or uuid4()),
    }


async def _create(
    client,
    fixture: dict[str, object],
    *,
    key: UUID | None = None,
    payload: dict | None = None,
):
    return await client.post(
        f"/api/v1/marketplace/professionals/{fixture['professional_id']}/requests",
        json=payload if payload is not None else _payload(fixture),
        headers=_headers(fixture, key),
    )


@pytest.mark.asyncio
async def test_reservation_uses_server_price_and_temporarily_occupies_slot(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        created = await _create(client, fixture)

        assert created.status_code == 201, created.text
        request = created.json()
        assert request["estado"] == "PENDIENTE_PAGO"
        assert request["monto_cotizado"] == "67.25"
        assert request["moneda"] == "USD"
        assert datetime.fromisoformat(request["hold_expira_at"]) > datetime.now(UTC)
        persisted = (
            (
                await db_session.execute(
                    text(
                        "SELECT empresa_id,servicio_id,monto_cotizado,created_at,fecha_slot_inicio,"
                        "fecha_slot_fin,hold_expira_at,estado FROM public.solicitud_contacto "
                        "WHERE solicitud_contacto_id=:id"
                    ),
                    {"id": UUID(request["id"])},
                )
            )
            .mappings()
            .one()
        )
        assert persisted["empresa_id"] == UUID(fixture["company_id"])
        assert persisted["servicio_id"] == fixture["service_id"]
        assert persisted["monto_cotizado"] == Decimal("67.25")
        assert persisted["fecha_slot_fin"] - persisted["fecha_slot_inicio"] == timedelta(minutes=60)
        hold_lifetime = persisted["hold_expira_at"] - persisted["created_at"]
        assert timedelta(minutes=9) < hold_lifetime < timedelta(minutes=11)

        availability_url = (
            f"/api/v1/marketplace/professionals/{fixture['professional_id']}/availability"
        )
        params = {
            "service_id": str(fixture["service_id"]),
            "fecha_desde": fixture["booking_date"].isoformat(),
            "dias": 1,
        }
        held = await client.get(availability_url, params=params)
        assert held.status_code == 200, held.text
        held_slot = held.json()["dias"][0]["slots"][0]
        assert held_slot["hora_inicio"] == "09:00:00"
        assert held_slot["ocupado"] is True

        await db_session.execute(
            text(
                "UPDATE public.solicitud_contacto SET created_at=now()-interval '2 minutes', "
                "hold_expira_at=now()-interval '1 second' "
                "WHERE solicitud_contacto_id=:id"
            ),
            {"id": UUID(request["id"])},
        )
        await db_session.commit()
        released = await client.get(availability_url, params=params)
        assert released.status_code == 200, released.text
        released_slot = released.json()["dias"][0]["slots"][0]
        assert released_slot["ocupado"] is False


@pytest.mark.asyncio
async def test_free_reservation_is_sent_without_payment_or_expiring_hold(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        await db_session.execute(
            text(
                "UPDATE public.servicio_profesional SET tarifa_referencial=0 "
                "WHERE servicio_id=:service_id"
            ),
            {"service_id": fixture["service_id"]},
        )
        await db_session.commit()

        response = await _create(fixture["client"], fixture)

        assert response.status_code == 201, response.text
        reservation = response.json()
        assert reservation["estado"] == "ENVIADA"
        assert reservation["monto_cotizado"] == "0.00"
        assert reservation["hold_expira_at"] is None
        payment_count = await db_session.scalar(
            text("SELECT count(*) FROM public.pago WHERE solicitud_contacto_id=:request_id"),
            {"request_id": UUID(reservation["id"])},
        )
        assert payment_count == 0
        availability = await fixture["client"].get(
            f"/api/v1/marketplace/professionals/{fixture['professional_id']}/availability",
            params={
                "service_id": str(fixture["service_id"]),
                "fecha_desde": fixture["booking_date"].isoformat(),
                "dias": 1,
            },
        )
        assert availability.status_code == 200, availability.text
        assert availability.json()["dias"][0]["slots"][0]["ocupado"] is True


@pytest.mark.asyncio
async def test_reservation_rejects_tampered_price_foreign_company_and_missing_csrf(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        tampered = await _create(
            client,
            fixture,
            payload={**_payload(fixture), "monto_cotizado": "0.01"},
        )
        foreign_company = await _create(
            client,
            fixture,
            payload={**_payload(fixture), "empresa_id": str(uuid4())},
        )
        no_csrf = await client.post(
            f"/api/v1/marketplace/professionals/{fixture['professional_id']}/requests",
            json=_payload(fixture),
            headers={"Idempotency-Key": str(uuid4())},
        )
        missing_key = await client.post(
            f"/api/v1/marketplace/professionals/{fixture['professional_id']}/requests",
            json=_payload(fixture),
            headers={"X-CSRF-Token": str(fixture["csrf"])},
        )
        seconds_precision = await _create(
            client,
            fixture,
            payload={**_payload(fixture), "hora_preferida": "09:00:01"},
        )
        outside_range = await _create(
            client,
            fixture,
            payload={
                **_payload(fixture),
                "fecha_preferida": (fixture["booking_date"] + timedelta(days=30)).isoformat(),
            },
        )

        assert tampered.status_code == 422
        assert foreign_company.status_code == 422
        assert no_csrf.status_code == 403
        assert missing_key.status_code == 422
        assert seconds_precision.status_code == 422
        assert outside_range.status_code == 422
        assert outside_range.json()["error"]["code"] == "MARKETPLACE_RESERVATION_DATE_OUT_OF_RANGE"
        count = await db_session.scalar(
            text("SELECT count(*) FROM public.solicitud_contacto WHERE colaborador_id=:profile"),
            {"profile": fixture["professional_id"]},
        )
        assert count == 0


@pytest.mark.asyncio
async def test_reservation_rejects_a_non_company_role(
    migrated_database: str, db_session: AsyncSession
) -> None:
    collaborator_id, email = await create_user(db_session, role_code="COLABORADOR", verified=True)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                f"/api/v1/marketplace/professionals/{uuid4()}/requests",
                json={
                    "servicio_id": str(uuid4()),
                    "fecha_preferida": "2026-10-10",
                    "hora_preferida": "09:00",
                    "descripcion": "Consulta de prueba",
                },
                headers={"X-CSRF-Token": csrf, "Idempotency-Key": str(uuid4())},
            )
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "MARKETPLACE_FORBIDDEN"
    finally:
        await cleanup_user(db_session, collaborator_id)


@pytest.mark.asyncio
async def test_reservation_rejects_stale_slot_and_reuses_idempotency_safely(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        key = uuid4()
        created = await _create(client, fixture, key=key)
        repeated = await _create(client, fixture, key=key)
        conflicting_replay = await _create(
            client,
            fixture,
            key=key,
            payload=_payload(fixture, description="Una solicitud diferente"),
        )
        stale_slot = await _create(client, fixture)

        assert created.status_code == 201, created.text
        assert repeated.status_code == 201, repeated.text
        assert repeated.json()["id"] == created.json()["id"]
        assert conflicting_replay.status_code == 409
        assert conflicting_replay.json()["error"]["code"] == "MARKETPLACE_IDEMPOTENCY_KEY_REUSED"
        assert stale_slot.status_code == 409
        assert stale_slot.json()["error"]["code"] == "MARKETPLACE_SLOT_UNAVAILABLE"
        count = await db_session.scalar(
            text("SELECT count(*) FROM public.solicitud_contacto WHERE colaborador_id=:profile"),
            {"profile": fixture["professional_id"]},
        )
        assert count == 1


@pytest.mark.asyncio
async def test_reservation_rejects_partial_overlap_but_allows_contiguous_slots(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        first = await _create(
            client, fixture, payload={**_payload(fixture), "hora_preferida": "09:00"}
        )
        assert first.status_code == 201, first.text

        await db_session.execute(
            text(
                "UPDATE public.servicio_profesional SET duracion_estimada_minutos=30 "
                "WHERE servicio_id=:id"
            ),
            {"id": fixture["service_id"]},
        )
        await db_session.commit()

        partial_overlap = await _create(
            client, fixture, payload={**_payload(fixture), "hora_preferida": "09:30"}
        )
        contiguous = await _create(
            client, fixture, payload={**_payload(fixture), "hora_preferida": "10:00"}
        )

        assert partial_overlap.status_code == 409
        assert partial_overlap.json()["error"]["code"] == "MARKETPLACE_SLOT_UNAVAILABLE"
        assert contiguous.status_code == 201, contiguous.text


@pytest.mark.asyncio
async def test_concurrent_reservations_for_the_same_slot_create_only_one_hold(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        first, second = await asyncio.gather(
            _create(client, fixture),
            _create(client, fixture),
        )

        assert sorted([first.status_code, second.status_code]) == [201, 409]
        conflict = first if first.status_code == 409 else second
        assert conflict.json()["error"]["code"] == "MARKETPLACE_SLOT_UNAVAILABLE"
        count = await db_session.scalar(
            text("SELECT count(*) FROM public.solicitud_contacto WHERE colaborador_id=:profile"),
            {"profile": fixture["professional_id"]},
        )
        assert count == 1
