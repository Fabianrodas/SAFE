"""Owned, audited, idempotent service management and historical boundaries."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from decimal import Decimal

import pytest
import pytest_asyncio
from alembic import command
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.collaborators.service_schemas import ServicePatchRequest
from app.modules.collaborators.services import update_own_service
from tests.conftest import alembic_config, api_client
from tests.integration.api.test_collaborator_profile import _cleanup, _create_identity, _login
from tests.integration.api.test_marketplace_reservations import _create, _prepared_marketplace

PATH = "/api/v1/collaborators/me/services"


def body(**overrides: object) -> dict:
    return {
        "nombre": " Asesoría inicial ",
        "descripcion": " Análisis financiero. ",
        "duracion_estimada_minutos": 60,
        "tarifa_referencial": "75.50",
        "modalidad": "VIRTUAL",
        "icon_key": "analytics",
        **overrides,
    }


def headers(csrf: str, key: str | None = None) -> dict[str, str]:
    return {"X-CSRF-Token": csrf, "Idempotency-Key": key or str(uuid.uuid4())}


@pytest_asyncio.fixture
async def own_services(migrated_database: str, db_session: AsyncSession) -> AsyncIterator[tuple]:
    user_id, email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            yield client, csrf, db_session, user_id
    finally:
        await db_session.rollback()
        await _cleanup(db_session, user_ids=[user_id], application_ids=[application_id])


@pytest.mark.asyncio
async def test_services_crud_persistence_logical_deactivation_and_audit(
    own_services: tuple,
) -> None:
    client, csrf, session, user_id = own_services
    initial = await client.get(PATH)
    assert initial.status_code == 200
    assert initial.json()["items"] == []
    created = await client.post(PATH, json=body(), headers=headers(csrf))
    assert created.status_code == 201, created.text
    service = created.json()
    assert service["nombre"] == "Asesoría inicial"
    assert service["descripcion"] == "Análisis financiero."
    assert service["tarifa_referencial"] == "75.50"
    assert service["moneda"] == "USD"
    assert service["activo"] is True
    assert service["icon_key"] == "analytics"
    assert "create_payload_hash" not in service
    assert "create_request_id" not in service
    path = f"{PATH}/{service['id']}"
    changed = await client.patch(
        path, json={"tarifa_referencial": "92.25", "descripcion": None}, headers=headers(csrf)
    )
    assert changed.status_code == 200
    assert changed.json()["tarifa_referencial"] == "92.25"
    assert changed.json()["descripcion"] is None
    assert (
        await client.patch(path, json={"activo": False}, headers=headers(csrf))
    ).status_code == 200
    assert (await client.get(PATH)).json()["items"][0]["activo"] is False
    assert (await client.get(PATH, params={"active_only": True})).json()["total"] == 0
    reactivated = await client.patch(path, json={"activo": True}, headers=headers(csrf))
    assert reactivated.status_code == 200
    assert reactivated.json()["id"] == service["id"]
    count_sql = text("SELECT count(*) FROM public.auditoria_cambio WHERE registro_id=:id")
    count = await session.scalar(count_sql, {"id": service["id"]})
    assert count == 4
    noop = await client.patch(path, json={"activo": True}, headers=headers(csrf))
    assert noop.status_code == 200
    assert await session.scalar(count_sql, {"id": service["id"]}) == count
    assert (await client.get(PATH)).json()["items"][0]["tarifa_referencial"] == "92.25"
    assert (
        await session.scalar(
            text("SELECT count(*) FROM public.auditoria_cambio WHERE usuario_id=:id"),
            {"id": user_id},
        )
        == 5
    )


@pytest.mark.asyncio
async def test_service_creation_replay_and_concurrent_requests_are_idempotent(
    own_services: tuple,
) -> None:
    client, csrf, session, _ = own_services
    key = str(uuid.uuid4())
    responses = await asyncio.gather(
        *[client.post(PATH, json=body(), headers=headers(csrf, key)) for _ in range(3)]
    )
    assert [r.status_code for r in responses] == [201, 201, 201]
    ids = {r.json()["id"] for r in responses}
    assert len(ids) == 1
    assert (await client.get(PATH)).json()["total"] == 1
    assert (
        await session.scalar(
            text("SELECT count(*) FROM public.auditoria_cambio WHERE registro_id=:id"),
            {"id": ids.pop()},
        )
        == 1
    )
    conflict = await client.post(PATH, json=body(nombre="Otro"), headers=headers(csrf, key))
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "SERVICE_IDEMPOTENCY_CONFLICT"


@pytest.mark.asyncio
async def test_deactivating_last_service_turns_off_marketplace_availability(
    own_services: tuple,
) -> None:
    client, csrf, session, user_id = own_services
    created = await client.post(PATH, json=body(), headers=headers(csrf))
    assert created.status_code == 201, created.text
    service_id = created.json()["id"]
    collaborator_id = await session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": user_id},
    )
    await session.execute(
        text(
            "INSERT INTO public.horario_disponibilidad "
            "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad,activo) "
            "VALUES (:id,1,'09:00','10:00','VIRTUAL',true)"
        ),
        {"id": collaborator_id},
    )
    await session.execute(
        text(
            "UPDATE public.colaborador SET estado_disponibilidad='DISPONIBLE',"
            "visible_marketplace=true WHERE colaborador_id=:id"
        ),
        {"id": collaborator_id},
    )
    await session.commit()

    deactivated = await client.patch(
        f"{PATH}/{service_id}", json={"activo": False}, headers=headers(csrf)
    )
    assert deactivated.status_code == 200, deactivated.text
    states = (
        (
            await session.execute(
                text(
                    "SELECT estado_disponibilidad,visible_marketplace FROM public.colaborador "
                    "WHERE colaborador_id=:id"
                ),
                {"id": collaborator_id},
            )
        )
        .mappings()
        .one()
    )
    assert states["estado_disponibilidad"] == "NO_DISPONIBLE"
    assert states["visible_marketplace"] is False
    assert (
        await session.scalar(
            text(
                "SELECT count(*) FROM public.auditoria_cambio "
                "WHERE tabla_afectada='colaborador' AND registro_id=:id"
            ),
            {"id": collaborator_id},
        )
        == 1
    )


@pytest.mark.asyncio
async def test_deactivating_one_of_multiple_services_preserves_availability(
    own_services: tuple,
) -> None:
    client, csrf, session, user_id = own_services
    first = await client.post(PATH, json=body(), headers=headers(csrf))
    second = await client.post(PATH, json=body(nombre="Seguimiento QA"), headers=headers(csrf))
    assert first.status_code == second.status_code == 201
    collaborator_id = await session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": user_id},
    )
    await session.execute(
        text(
            "INSERT INTO public.horario_disponibilidad "
            "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad,activo) "
            "VALUES (:id,1,'09:00','10:00','VIRTUAL',true)"
        ),
        {"id": collaborator_id},
    )
    await session.execute(
        text(
            "UPDATE public.colaborador SET estado_disponibilidad='DISPONIBLE',"
            "visible_marketplace=true WHERE colaborador_id=:id"
        ),
        {"id": collaborator_id},
    )
    await session.commit()

    deactivated = await client.patch(
        f"{PATH}/{first.json()['id']}", json={"activo": False}, headers=headers(csrf)
    )
    assert deactivated.status_code == 200, deactivated.text
    states = (
        (
            await session.execute(
                text(
                    "SELECT estado_disponibilidad,visible_marketplace FROM public.colaborador "
                    "WHERE colaborador_id=:id"
                ),
                {"id": collaborator_id},
            )
        )
        .mappings()
        .one()
    )
    assert states["estado_disponibilidad"] == "DISPONIBLE"
    assert states["visible_marketplace"] is True


@pytest.mark.asyncio
async def test_service_payloads_reject_invalid_types_bounds_and_mass_assignment(
    own_services: tuple,
) -> None:
    client, csrf, _, _ = own_services
    invalid = [
        {"nombre": " "},
        {"nombre": "x" * 161},
        {"nombre": None},
        {"descripcion": "x" * 5001},
        {"duracion_estimada_minutos": 0},
        {"duracion_estimada_minutos": -1},
        {"duracion_estimada_minutos": 1441},
        {"duracion_estimada_minutos": 1.5},
        {"duracion_estimada_minutos": True},
        {"duracion_estimada_minutos": "60"},
        {"duracion_estimada_minutos": None},
        {"tarifa_referencial": "-0.01"},
        {"tarifa_referencial": "1.234"},
        {"tarifa_referencial": "10000000.00"},
        {"tarifa_referencial": "NaN"},
        {"tarifa_referencial": "Infinity"},
        {"tarifa_referencial": True},
        {"tarifa_referencial": None},
        {"modalidad": "AMBAS"},
        {"modalidad": None},
        {"icon_key": "script"},
        {"moneda": "EUR"},
        {"activo": False},
        {"colaborador_id": str(uuid.uuid4())},
        {"servicio_id": str(uuid.uuid4())},
    ]
    for change in invalid:
        response = await client.post(PATH, json=body(**change), headers=headers(csrf))
        assert response.status_code == 422, (change, response.text)
    assert (await client.get(PATH)).json()["total"] == 0
    created = await client.post(PATH, json=body(), headers=headers(csrf))
    path = f"{PATH}/{created.json()['id']}"
    for change in [*invalid[:22], {}, {"activo": "false"}, {"activo": None}, {"deleted_at": "now"}]:
        response = await client.patch(path, json=change, headers=headers(csrf))
        assert response.status_code == 422, (change, response.text)
    assert (await client.get(PATH)).json()["items"][0]["nombre"] == "Asesoría inicial"


@pytest.mark.asyncio
async def test_service_ownership_authentication_csrf_and_pagination(
    own_services: tuple, migrated_database: str
) -> None:
    client, csrf, session, _ = own_services
    other_id, other_email, application_id = await _create_identity(
        session, role_code="COLABORADOR", profile=True
    )
    admin_id, admin_email, _ = await _create_identity(session, role_code="ADMIN")
    await session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        service = (await client.post(PATH, json=body(), headers=headers(csrf))).json()
        path = f"{PATH}/{service['id']}"
        assert (await client.post(PATH, json=body())).status_code == 403
        assert (await client.patch(path, json={"activo": False})).status_code == 403
        assert (
            await client.post(PATH, json=body(), headers={"X-CSRF-Token": csrf})
        ).status_code == 422
        assert (
            await client.post(PATH, json=body(), headers=headers(csrf, "bad"))
        ).status_code == 422
        async with api_client(settings) as other:
            assert (await other.get(PATH)).status_code == 401
            other_csrf = await _login(other, other_email)
            assert (await other.get(PATH)).json()["items"] == []
            forbidden = await other.patch(path, json={"activo": False}, headers=headers(other_csrf))
            assert forbidden.status_code == 404
            absent = await other.patch(
                f"{PATH}/{uuid.uuid4()}", json={"activo": False}, headers=headers(other_csrf)
            )
            assert absent.json()["error"]["code"] == forbidden.json()["error"]["code"]
        async with api_client(settings) as admin:
            admin_csrf = await _login(admin, admin_email)
            assert (await admin.get(PATH)).status_code == 403
            assert (
                await admin.post(PATH, json=body(), headers=headers(admin_csrf))
            ).status_code == 403
        second = await client.post(PATH, json=body(nombre="Segundo"), headers=headers(csrf))
        assert second.status_code == 201
        first_page = (await client.get(PATH, params={"page_size": 1})).json()
        next_page = (await client.get(PATH, params={"page": 2, "page_size": 1})).json()
        assert first_page["total"] == next_page["total"] == 2
        assert first_page["items"][0]["id"] != next_page["items"][0]["id"]
        for params in [{"page": 0}, {"page_size": 0}, {"page_size": 101}]:
            assert (await client.get(PATH, params=params)).status_code == 422
    finally:
        await session.rollback()
        await _cleanup(session, user_ids=[other_id, admin_id], application_ids=[application_id])


@pytest.mark.asyncio
async def test_service_limit_is_serialized_under_concurrent_creation(own_services: tuple) -> None:
    client, csrf, session, user_id = own_services
    await session.execute(
        text(
            "INSERT INTO public.servicio_profesional "
            "(colaborador_id,nombre,tarifa_referencial,duracion_estimada_minutos,modalidad) "
            "SELECT c.colaborador_id,'Service '||n,0,1,'VIRTUAL' "
            "FROM public.colaborador c CROSS JOIN generate_series(1,99) n WHERE c.usuario_id=:id"
        ),
        {"id": user_id},
    )
    await session.commit()
    responses = await asyncio.gather(
        *[client.post(PATH, json=body(), headers=headers(csrf)) for _ in range(2)]
    )
    assert sorted(r.status_code for r in responses) == [201, 409]
    assert (
        next(r for r in responses if r.status_code == 409).json()["error"]["code"]
        == "SERVICE_LIMIT_REACHED"
    )
    assert (await client.get(PATH)).json()["total"] == 100


@pytest.mark.asyncio
async def test_service_edits_preserve_existing_quote_and_deactivation_hides_new_bookings(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        client = fixture["client"]
        created = await _create(client, fixture)
        assert created.status_code == 201
        request_id = created.json()["id"]
        owner_id = fixture["profiles"][0][0]
        await update_own_service(
            db_session,
            owner_id,
            fixture["service_id"],
            ServicePatchRequest(
                tarifa_referencial=Decimal("900.00"), duracion_estimada_minutos=120, activo=False
            ),
        )
        await db_session.commit()
        snapshot = (
            (
                await db_session.execute(
                    text(
                        "SELECT servicio_id,monto_cotizado,"
                        "fecha_slot_fin-fecha_slot_inicio AS duration "
                        "FROM public.solicitud_contacto WHERE solicitud_contacto_id=:id"
                    ),
                    {"id": request_id},
                )
            )
            .mappings()
            .one()
        )
        assert snapshot["servicio_id"] == fixture["service_id"]
        assert snapshot["monto_cotizado"] == Decimal("67.25")
        assert snapshot["duration"].total_seconds() == 3600
        assert (await _create(client, fixture)).status_code == 404
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.servicio_profesional WHERE servicio_id=:id"),
                {"id": fixture["service_id"]},
            )
            == 1
        )


@pytest.mark.asyncio
async def test_service_migration_roundtrip_preserves_legacy_records(
    own_services: tuple, migrated_database: str
) -> None:
    client, csrf, session, _ = own_services
    service = (await client.post(PATH, json=body(), headers=headers(csrf))).json()
    config = alembic_config(migrated_database)
    await session.commit()
    try:
        command.downgrade(config, "0022_collaborator_specialties")
        row = (
            (
                await session.execute(
                    text(
                        "SELECT nombre,tarifa_referencial FROM public.servicio_profesional "
                        "WHERE servicio_id=:id"
                    ),
                    {"id": service["id"]},
                )
            )
            .mappings()
            .one()
        )
        assert row["tarifa_referencial"] == Decimal("75.50")
        assert row["nombre"] == "Asesoría inicial"
        await session.commit()
        command.upgrade(config, "head")
        current = (await client.get(PATH)).json()["items"][0]
        assert current["id"] == service["id"]
        assert current["icon_key"] == "accounting"
        assert (
            await session.scalar(text("SELECT to_regclass('public.uq_service_create_request')"))
            is not None
        )
    finally:
        await session.rollback()
        command.upgrade(config, "head")
