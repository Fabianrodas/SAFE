"""Atomic, owner-only weekly availability updates."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import time

import pytest
import pytest_asyncio
from alembic import command
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, to_sync_url
from tests.conftest import alembic_config, api_client
from tests.integration.api.test_collaborator_profile import (
    _cleanup,
    _create_identity,
    _login,
)

_PROFILE_PATH = "/api/v1/collaborators/me/profile"


def _window(
    start: str = "09:00",
    end: str = "10:00",
    *,
    day: int = 1,
    mode: str | None = "VIRTUAL",
    schedule_id: str | None = None,
) -> dict[str, object]:
    return {
        "id": schedule_id,
        "dia_semana": day,
        "hora_inicio": start,
        "hora_fin": end,
        "modalidad": mode,
    }


async def _profile(client) -> dict:
    response = await client.get(_PROFILE_PATH)
    assert response.status_code == 200, response.text
    return response.json()


async def _patch(client, payload: dict):
    csrf = client.cookies["safe_csrf"]
    return await client.patch(
        _PROFILE_PATH,
        json=payload,
        headers={"X-CSRF-Token": csrf},
    )


@pytest_asyncio.fixture
async def own_profile(
    migrated_database: str, db_session: AsyncSession
) -> AsyncIterator[tuple[uuid.UUID, str, uuid.UUID, str]]:
    user_id, email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    assert application_id is not None
    await db_session.commit()
    try:
        yield user_id, email, application_id, migrated_database
    finally:
        await _cleanup(db_session, user_ids=[user_id], application_ids=[application_id])


@pytest.mark.asyncio
async def test_profile_persists_adjacent_local_windows_and_timezone_atomically(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str],
) -> None:
    _, email, _, database_url = own_profile
    settings = Settings(_env_file=None, database_url=database_url, cookie_secure_override=False)

    async with api_client(settings) as client:
        await _login(client, email)
        before = await _profile(client)
        assert before["disponibilidad_version"] == 0
        payload = {
            "modalidad_atencion": "AMBAS",
            "zona_horaria": "Europe/Berlin",
            "disponibilidad_version": before["disponibilidad_version"],
            "horarios_disponibilidad": [
                _window("09:00", "10:00", mode="VIRTUAL"),
                _window("10:00", "11:00", mode="PRESENCIAL"),
            ],
        }
        saved = await _patch(client, payload)
        assert saved.status_code == 200, saved.text
        body = saved.json()
        assert body["zona_horaria"] == "Europe/Berlin"
        assert body["modalidad_atencion"] == "AMBAS"
        assert body["disponibilidad_version"] == 1
        assert [item["hora_inicio"] for item in body["horarios_disponibilidad"]] == [
            "09:00:00",
            "10:00:00",
        ]
        assert len({item["id"] for item in body["horarios_disponibilidad"]}) == 2
        refreshed = await _profile(client)
        assert refreshed["horarios_disponibilidad"] == body["horarios_disponibilidad"]


@pytest.mark.asyncio
async def test_overlap_and_invalid_timezone_leave_profile_and_schedule_unchanged(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str],
) -> None:
    _, email, _, database_url = own_profile
    settings = Settings(_env_file=None, database_url=database_url, cookie_secure_override=False)

    async with api_client(settings) as client:
        await _login(client, email)
        initial = await _profile(client)
        version = initial["disponibilidad_version"]
        overlapping = await _patch(
            client,
            {
                "nombres": "No guardar en transacción parcial",
                "modalidad_atencion": "AMBAS",
                "disponibilidad_version": version,
                "horarios_disponibilidad": [
                    _window("09:00", "10:00", mode="VIRTUAL"),
                    _window("09:59", "11:00", mode="PRESENCIAL"),
                ],
            },
        )
        assert overlapping.status_code == 422, overlapping.text
        assert overlapping.json()["error"]["code"] == "SCHEDULE_OVERLAP"

        bad_zone = await _patch(
            client,
            {"zona_horaria": "Mars/Olympus", "disponibilidad_version": version},
        )
        assert bad_zone.status_code == 422
        assert bad_zone.json()["error"]["code"] == "TIMEZONE_INVALID"

        strict_time = await _patch(
            client,
            {
                "disponibilidad_version": version,
                "horarios_disponibilidad": [_window("24:00", "25:00")],
            },
        )
        assert strict_time.status_code == 422

        unchanged = await _profile(client)
        assert unchanged["nombres"] == "Ada"
        assert unchanged["modalidad_atencion"] == "VIRTUAL"
        assert unchanged["zona_horaria"] == "America/Guayaquil"
        assert unchanged["disponibilidad_version"] == version
        assert unchanged["horarios_disponibilidad"] == []


@pytest.mark.asyncio
async def test_stale_identical_retry_is_idempotent_but_changed_retry_conflicts(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str],
) -> None:
    _, email, _, database_url = own_profile
    settings = Settings(_env_file=None, database_url=database_url, cookie_secure_override=False)

    async with api_client(settings) as client:
        await _login(client, email)
        initial = await _profile(client)
        command = {
            "disponibilidad_version": initial["disponibilidad_version"],
            "horarios_disponibilidad": [_window("09:00", "10:00")],
        }
        first = await _patch(client, command)
        assert first.status_code == 200, first.text
        replay = await _patch(client, command)
        assert replay.status_code == 200, replay.text
        assert replay.json()["disponibilidad_version"] == 1
        assert replay.json()["horarios_disponibilidad"] == first.json()["horarios_disponibilidad"]

        changed = await _patch(
            client,
            {
                "disponibilidad_version": initial["disponibilidad_version"],
                "horarios_disponibilidad": [_window("11:00", "12:00")],
            },
        )
        assert changed.status_code == 409
        assert changed.json()["error"]["code"] == "AVAILABILITY_VERSION_CONFLICT"


@pytest.mark.asyncio
async def test_concurrent_schedule_edits_cannot_silently_overwrite_each_other(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str],
) -> None:
    _, email, _, database_url = own_profile
    settings = Settings(_env_file=None, database_url=database_url, cookie_secure_override=False)

    async with api_client(settings) as first_client, api_client(settings) as second_client:
        await _login(first_client, email)
        await _login(second_client, email)
        version = (await _profile(first_client))["disponibilidad_version"]
        responses = await asyncio.gather(
            _patch(
                first_client,
                {
                    "disponibilidad_version": version,
                    "horarios_disponibilidad": [_window("09:00", "10:00", day=1)],
                },
            ),
            _patch(
                second_client,
                {
                    "disponibilidad_version": version,
                    "horarios_disponibilidad": [_window("09:00", "10:00", day=2)],
                },
            ),
        )
        assert sorted(response.status_code for response in responses) == [200, 409]
        final = await _profile(first_client)
        assert final["disponibilidad_version"] == version + 1
        assert len(final["horarios_disponibilidad"]) == 1


@pytest.mark.asyncio
async def test_schedule_cannot_reference_another_collaborators_window(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str], db_session: AsyncSession
) -> None:
    _, own_email, _, database_url = own_profile
    foreign_id, _, foreign_application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    foreign_schedule_id = uuid.uuid4()
    await db_session.execute(
        text(
            "INSERT INTO public.horario_disponibilidad "
            "(horario_id,colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad) "
            "VALUES (:id,(SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:user),"
            "1,'09:00','10:00','VIRTUAL')"
        ),
        {"id": foreign_schedule_id, "user": foreign_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=database_url, cookie_secure_override=False)

    try:
        async with api_client(settings) as client:
            await _login(client, own_email)
            current = await _profile(client)
            response = await _patch(
                client,
                {
                    "disponibilidad_version": current["disponibilidad_version"],
                    "horarios_disponibilidad": [
                        _window(schedule_id=str(foreign_schedule_id)),
                    ],
                },
            )
            assert response.status_code == 422
            assert response.json()["error"]["code"] == "SCHEDULE_ID_INVALID"
            assert str(foreign_schedule_id) not in response.text
    finally:
        await _cleanup(db_session, user_ids=[foreign_id], application_ids=[foreign_application_id])


@pytest.mark.asyncio
async def test_removing_last_schedule_while_available_hides_marketplace_profile(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str],
    db_session: AsyncSession,
) -> None:
    user_id, email, _, database_url = own_profile
    settings = Settings(_env_file=None, database_url=database_url, cookie_secure_override=False)
    async with api_client(settings) as client:
        csrf = await _login(client, email)
        service = await client.post(
            "/api/v1/collaborators/me/services",
            json={
                "nombre": "Asesoría QA",
                "duracion_estimada_minutos": 60,
                "tarifa_referencial": "75.00",
                "modalidad": "VIRTUAL",
            },
            headers={"X-CSRF-Token": csrf, "Idempotency-Key": str(uuid.uuid4())},
        )
        assert service.status_code == 201, service.text
        enabled = await _patch(
            client,
            {
                "estado_disponibilidad": "DISPONIBLE",
                "disponibilidad_version": 0,
                "horarios_disponibilidad": [
                    _window("09:00", "10:00", day=1, mode="VIRTUAL"),
                ],
            },
        )
        assert enabled.status_code == 200, enabled.text
        assert enabled.json()["estado_disponibilidad"] == "DISPONIBLE"

        cleared = await _patch(
            client,
            {"disponibilidad_version": 1, "horarios_disponibilidad": []},
        )

    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["estado_disponibilidad"] == "NO_DISPONIBLE"
    states = (
        (
            await db_session.execute(
                text(
                    "SELECT estado_disponibilidad,visible_marketplace FROM public.colaborador "
                    "WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
        )
        .mappings()
        .one()
    )
    assert states["estado_disponibilidad"] == "NO_DISPONIBLE"
    assert states["visible_marketplace"] is False


@pytest.mark.asyncio
async def test_cannot_publish_when_no_schedule_fits_an_active_service(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str],
) -> None:
    _, email, _, database_url = own_profile
    settings = Settings(_env_file=None, database_url=database_url, cookie_secure_override=False)
    async with api_client(settings) as client:
        csrf = await _login(client, email)
        service = await client.post(
            "/api/v1/collaborators/me/services",
            json={
                "nombre": "Asesoría de una hora",
                "duracion_estimada_minutos": 60,
                "tarifa_referencial": "75.00",
                "modalidad": "VIRTUAL",
            },
            headers={"X-CSRF-Token": csrf, "Idempotency-Key": str(uuid.uuid4())},
        )
        assert service.status_code == 201, service.text

        response = await _patch(
            client,
            {
                "estado_disponibilidad": "DISPONIBLE",
                "disponibilidad_version": 0,
                "horarios_disponibilidad": [
                    _window("09:00", "09:30", day=1, mode="VIRTUAL"),
                ],
            },
        )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "COLLABORATOR_BOOKABLE_SERVICE_REQUIRED"


@pytest.mark.asyncio
async def test_database_exclusion_is_a_last_defense_for_direct_writes(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str], db_session: AsyncSession
) -> None:
    user_id, _, _, _ = own_profile
    collaborator_id = await db_session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": user_id},
    )
    assert collaborator_id is not None
    await db_session.execute(
        text(
            "INSERT INTO public.horario_disponibilidad "
            "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad) "
            "VALUES (:id,1,'09:00','10:00','VIRTUAL')"
        ),
        {"id": collaborator_id},
    )
    await db_session.commit()
    await db_session.execute(
        text(
            "INSERT INTO public.horario_disponibilidad "
            "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad) "
            "VALUES (:id,1,'09:30','10:30','PRESENCIAL')"
        ),
        {"id": collaborator_id},
    )
    with pytest.raises(IntegrityError):
        await db_session.commit()
    await db_session.rollback()
    active_count = await db_session.scalar(
        text(
            "SELECT count(*) FROM public.horario_disponibilidad WHERE colaborador_id=:id AND activo"
        ),
        {"id": collaborator_id},
    )
    assert active_count == 1


@pytest.mark.asyncio
async def test_migration_roundtrip_preserves_schedule_rows(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str], db_session: AsyncSession
) -> None:
    user_id, _, _, database_url = own_profile
    collaborator_id = await db_session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": user_id},
    )
    schedule_id = uuid.uuid4()
    await db_session.execute(
        text(
            "INSERT INTO public.horario_disponibilidad "
            "(horario_id,colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad) "
            "VALUES (:schedule,:collaborator,3,'13:00','14:00','VIRTUAL')"
        ),
        {"schedule": schedule_id, "collaborator": collaborator_id},
    )
    await db_session.commit()
    config = alembic_config(database_url)
    sync_engine = create_engine(to_sync_url(database_url))
    try:
        command.downgrade(config, "0023_collaborator_services")
        with sync_engine.connect() as connection:
            assert (
                connection.scalar(
                    text("SELECT to_regclass('public.ex_horario_disponibilidad_sin_solapamiento')")
                )
                is None
            )
            assert (
                connection.scalar(
                    text(
                        "SELECT horario_id FROM public.horario_disponibilidad WHERE horario_id=:id"
                    ),
                    {"id": schedule_id},
                )
                == schedule_id
            )
        command.upgrade(config, "head")
        with sync_engine.connect() as connection:
            assert (
                connection.scalar(
                    text(
                        "SELECT availability_version FROM public.colaborador "
                        "WHERE colaborador_id=:id"
                    ),
                    {"id": collaborator_id},
                )
                == 0
            )
            assert (
                connection.scalar(
                    text("SELECT to_regclass('public.ex_horario_disponibilidad_sin_solapamiento')")
                )
                is not None
            )
    finally:
        command.upgrade(config, "head")
        sync_engine.dispose()


@pytest.mark.asyncio
async def test_migration_refuses_legacy_overlap_without_partial_schema_changes(
    own_profile: tuple[uuid.UUID, str, uuid.UUID, str], db_session: AsyncSession
) -> None:
    user_id, _, _, database_url = own_profile
    collaborator_id = await db_session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": user_id},
    )
    await db_session.commit()
    schedule_ids = [uuid.uuid4(), uuid.uuid4()]
    config = alembic_config(database_url)
    sync_engine = create_engine(to_sync_url(database_url))
    try:
        command.downgrade(config, "0023_collaborator_services")
        for schedule_id, (start, end) in zip(
            schedule_ids, [("09:00", "10:00"), ("09:30", "10:30")], strict=True
        ):
            await db_session.execute(
                text(
                    "INSERT INTO public.horario_disponibilidad "
                    "(horario_id,colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad) "
                    "VALUES (:schedule,:collaborator,1,:start,:end,'VIRTUAL')"
                ),
                {
                    "schedule": schedule_id,
                    "collaborator": collaborator_id,
                    "start": time.fromisoformat(start),
                    "end": time.fromisoformat(end),
                },
            )
        await db_session.commit()
        with pytest.raises(DBAPIError, match="existing active windows overlap"):
            command.upgrade(config, "head")
        with sync_engine.connect() as connection:
            assert connection.scalar(text("SELECT version_num FROM alembic_version")) == (
                "0023_collaborator_services"
            )
            assert (
                connection.scalar(
                    text("SELECT to_regclass('public.ex_horario_disponibilidad_sin_solapamiento')")
                )
                is None
            )
            assert (
                connection.scalar(
                    text(
                        "SELECT count(*) FROM information_schema.columns "
                        "WHERE table_schema='public' AND table_name='colaborador' "
                        "AND column_name='availability_version'"
                    )
                )
                == 0
            )
            assert (
                connection.scalar(
                    text(
                        "SELECT count(*) FROM public.horario_disponibilidad "
                        "WHERE horario_id IN (:id_1,:id_2)"
                    ),
                    {"id_1": schedule_ids[0], "id_2": schedule_ids[1]},
                )
                == 2
            )
    finally:
        await db_session.rollback()
        for schedule_id in schedule_ids:
            await db_session.execute(
                text("DELETE FROM public.horario_disponibilidad WHERE horario_id=:id"),
                {"id": schedule_id},
            )
        await db_session.commit()
        command.upgrade(config, "head")
        sync_engine.dispose()
