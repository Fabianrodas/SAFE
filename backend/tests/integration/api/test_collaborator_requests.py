"""Collaborator request reads are owner-scoped and release company contact safely."""

from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_collaborator_profile import (
    _cleanup as _cleanup_collaborator,
)
from tests.integration.api.test_collaborator_profile import (
    _create_identity,
)
from tests.integration.api.test_collaborator_profile import (
    _login as _login_collaborator,
)
from tests.integration.api.test_company_registration import _login
from tests.integration.api.test_marketplace_reservations import (
    _prepared_marketplace,
)
from tests.integration.api.test_marketplace_search import _create_professional

PATH = "/api/v1/collaborators/me/requests"


async def _insert_request(
    session: AsyncSession,
    *,
    company_id: str,
    collaborator_id: UUID,
    service_id: UUID,
    state: str,
    description: str,
) -> UUID:
    request_id = await session.scalar(
        text(
            "INSERT INTO public.solicitud_contacto "
            "(empresa_id,colaborador_id,servicio_id,fecha_preferida,hora_preferida,"
            "descripcion,estado,monto_cotizado) "
            "VALUES (:company,:collaborator,:service,:preferred_date,:preferred_time,"
            ":description,:state,67.25) RETURNING solicitud_contacto_id"
        ),
        {
            "company": UUID(company_id),
            "collaborator": collaborator_id,
            "service": service_id,
            "preferred_date": date(2030, 4, 5),
            "preferred_time": time(9, 30),
            "description": description,
            "state": state,
        },
    )
    assert request_id is not None
    return request_id


@pytest_asyncio.fixture
async def collaborator_requests(
    migrated_database: str, db_session: AsyncSession
) -> AsyncIterator[dict[str, object]]:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        owner_user_id, _, owner_id, _ = fixture["profiles"][0]
        foreign_profile = await _create_professional(
            db_session,
            names=("Otra", "Colaboradora"),
            specialty_code="TRIBUTARIO",
            rate=70,
            profession="Contadora",
            active_service=True,
        )
        fixture["profiles"].append(foreign_profile)
        owner_service_id = fixture["service_id"]
        foreign_service_id = await db_session.scalar(
            text(
                "SELECT servicio_id FROM public.servicio_profesional "
                "WHERE colaborador_id=:id AND activo LIMIT 1"
            ),
            {"id": foreign_profile[2]},
        )
        assert foreign_service_id is not None

        await db_session.execute(
            text(
                "UPDATE public.empresa SET correo_empresarial='contacto@acme.example',"
                "telefono_empresarial='+593 2 555 0101' WHERE empresa_id=:id"
            ),
            {"id": UUID(str(fixture["company_id"]))},
        )
        own_pending = await _insert_request(
            db_session,
            company_id=str(fixture["company_id"]),
            collaborator_id=owner_id,
            service_id=owner_service_id,
            state="ENVIADA",
            description="Solicitud pendiente propia",
        )
        own_rejected = await _insert_request(
            db_session,
            company_id=str(fixture["company_id"]),
            collaborator_id=owner_id,
            service_id=owner_service_id,
            state="RECHAZADA",
            description="Solicitud ya respondida",
        )
        own_unpaid = await _insert_request(
            db_session,
            company_id=str(fixture["company_id"]),
            collaborator_id=owner_id,
            service_id=owner_service_id,
            state="PENDIENTE_PAGO",
            description="No debe aparecer antes del pago",
        )
        foreign_pending = await _insert_request(
            db_session,
            company_id=str(fixture["company_id"]),
            collaborator_id=foreign_profile[2],
            service_id=foreign_service_id,
            state="ENVIADA",
            description="Solicitud de otra colaboradora",
        )
        await db_session.commit()

        owner_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"),
            {"id": owner_user_id},
        )
        requester_email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:id"),
            {"id": UUID(str(fixture["requester_id"]))},
        )
        assert owner_email is not None
        assert requester_email is not None
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as owner_client:
            csrf = await _login(owner_client, owner_email)
            yield {
                **fixture,
                "company_client": fixture["client"],
                "client": owner_client,
                "csrf": csrf,
                "owner_id": owner_id,
                "own_pending": own_pending,
                "own_rejected": own_rejected,
                "own_unpaid": own_unpaid,
                "foreign_pending": foreign_pending,
                "settings": settings,
                "requester_email": requester_email,
                "session": db_session,
            }


@pytest.mark.asyncio
async def test_collaborator_request_list_is_private_paginated_and_excludes_unpaid_or_answered(
    collaborator_requests: dict[str, object],
) -> None:
    fixture = collaborator_requests
    client = fixture["client"]
    response = await client.get(PATH)
    assert response.status_code == 200, response.text
    payload = response.json()
    ids = {item["id"] for item in payload["items"]}
    assert payload["total"] == 2
    assert ids == {str(fixture["own_pending"]), str(fixture["own_rejected"])}
    assert str(fixture["own_unpaid"]) not in ids
    assert str(fixture["foreign_pending"]) not in ids
    assert all(item["empresa"]["contacto"] is None for item in payload["items"])

    pending = await client.get(PATH, params={"estado": "ENVIADA", "page_size": 1})
    rejected = await client.get(PATH, params={"estado": "RECHAZADA"})
    empty_page = await client.get(PATH, params={"estado": "ENVIADA", "page": 2, "page_size": 1})
    assert pending.status_code == rejected.status_code == empty_page.status_code == 200
    assert pending.json()["total"] == 1
    assert pending.json()["items"][0]["id"] == str(fixture["own_pending"])
    assert rejected.json()["items"][0]["id"] == str(fixture["own_rejected"])
    assert empty_page.json()["items"] == []
    assert empty_page.json()["total"] == 1


@pytest.mark.asyncio
async def test_collaborator_request_detail_hides_company_contact_until_release(
    collaborator_requests: dict[str, object], db_session: AsyncSession
) -> None:
    fixture = collaborator_requests
    client = fixture["client"]
    request_id = fixture["own_pending"]
    start = datetime(2030, 4, 5, 9, 30, tzinfo=UTC)
    await db_session.execute(
        text(
            "INSERT INTO public.cita "
            "(cita_id,solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
            "modalidad,estado,enlace_reunion,ubicacion) "
            "VALUES (:id,:request,:collaborator,:start,:end,'VIRTUAL','CONFIRMADA',"
            "'https://meet.example/private','Sala privada de prueba')"
        ),
        {
            "id": UUID("a2bc0038-40ce-4f7f-ae53-fd8d28ea8e31"),
            "request": request_id,
            "collaborator": fixture["owner_id"],
            "start": start,
            "end": start + timedelta(minutes=60),
        },
    )
    await db_session.commit()
    before = await client.get(f"{PATH}/{request_id}")
    assert before.status_code == 200, before.text
    safe = before.json()
    assert safe["empresa"]["contacto"] is None
    assert safe["cita"] is None
    assert safe["servicio"]["nombre"] == "Asesoría inicial"
    assert safe["monto_cotizado"] == "67.25"
    assert "ruc" not in safe["empresa"]
    assert "representante" not in safe["empresa"]
    assert "direccion" not in safe["empresa"]

    await db_session.execute(
        text(
            "UPDATE public.solicitud_contacto SET estado='CONTACTO_LIBERADO',"
            "contacto_liberado_at=clock_timestamp() WHERE solicitud_contacto_id=:id"
        ),
        {"id": request_id},
    )
    await db_session.commit()
    after = await client.get(f"{PATH}/{request_id}")
    assert after.status_code == 200, after.text
    assert after.json()["empresa"]["contacto"] == {
        "correo": "contacto@acme.example",
        "telefono": "+593 2 555 0101",
    }
    assert after.json()["cita"]["estado"] == "CONFIRMADA"
    assert after.json()["cita"]["enlace_reunion"] == "https://meet.example/private"
    assert after.json()["cita"]["ubicacion"] == "Sala privada de prueba"
    assert after.json()["contacto_liberado_at"] is not None


@pytest.mark.asyncio
async def test_collaborator_request_routes_require_approved_owner_and_hide_foreign_ids(
    collaborator_requests: dict[str, object],
) -> None:
    fixture = collaborator_requests
    settings = fixture["settings"]
    request_id = fixture["own_pending"]
    foreign_id = fixture["foreign_pending"]
    async with api_client(settings) as anonymous:
        assert (await anonymous.get(PATH)).status_code == 401
        assert (await anonymous.get(f"{PATH}/{request_id}")).status_code == 401

    company_client = fixture["company_client"]
    assert (await company_client.get(PATH)).status_code == 403
    foreign_detail = await fixture["client"].get(f"{PATH}/{foreign_id}")
    assert foreign_detail.status_code == 404
    assert foreign_detail.json()["error"]["code"] == "COLLABORATOR_REQUEST_NOT_FOUND"

    unapproved_id, unapproved_email, application_id = await _create_identity(
        fixture["session"], role_code="COLABORADOR"
    )
    await fixture["session"].commit()
    try:
        async with api_client(settings) as unapproved:
            await _login_collaborator(unapproved, unapproved_email)
            unavailable = await unapproved.get(PATH)
        assert unavailable.status_code == 403
        assert unavailable.json()["error"]["code"] == "COLLABORATOR_PROFILE_UNAVAILABLE"
    finally:
        await fixture["session"].rollback()
        await _cleanup_collaborator(
            fixture["session"],
            user_ids=[unapproved_id],
            application_ids=[application_id] if application_id is not None else [],
        )


@pytest.mark.asyncio
async def test_collaborator_request_query_rejects_invalid_state_and_pagination(
    collaborator_requests: dict[str, object],
) -> None:
    client = collaborator_requests["client"]
    for params in [
        {"estado": "UNKNOWN"},
        {"page": 0},
        {"page": 100001},
        {"page_size": 0},
        {"page_size": 101},
    ]:
        response = await client.get(PATH, params=params)
        assert response.status_code == 422, (params, response.text)
