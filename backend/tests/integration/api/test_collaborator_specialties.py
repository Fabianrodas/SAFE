"""Persisted specialty sets, private credentials and transactional boundaries."""

import asyncio
import uuid
from collections.abc import AsyncIterator

import pytest
import pytest_asyncio
from alembic import command
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import alembic_config, api_client
from tests.integration.api.test_collaborator_profile import _cleanup, _create_identity, _login

PATH = "/api/v1/collaborators/me/profile"
ONE = "75000000-0000-4000-8000-000000000001"
TWO = "75000000-0000-4000-8000-000000000006"


def specialty(identity: str, primary: bool, years: int | None = None) -> dict:
    return {
        "especialidad_id": identity,
        "es_principal": primary,
        "anios_experiencia": years,
    }


@pytest_asyncio.fixture
async def own_specialty_client(
    migrated_database: str, db_session: AsyncSession
) -> AsyncIterator[tuple]:
    user_id, email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            yield client, csrf, db_session, user_id
    finally:
        await db_session.rollback()
        await _cleanup(db_session, user_ids=[user_id], application_ids=[application_id])


@pytest.mark.asyncio
async def test_specialties_and_credentials_persist_and_reactivate_without_losing_identity(
    own_specialty_client: tuple,
) -> None:
    client, csrf, session, user_id = own_specialty_client
    patch = {
        "nombres": "Ada Persistida",
        "numero_licencia": " LIC-123 ",
        "entidad_emisora": " Organismo declarado ",
        "especialidades": [specialty(ONE, True, 7), specialty(TWO, False)],
    }
    saved = await client.patch(PATH, json=patch, headers={"X-CSRF-Token": csrf})
    assert saved.status_code == 200, saved.text
    data = saved.json()
    assert data["nombres"] == "Ada Persistida"
    assert data["numero_licencia"] == "LIC-123"
    assert data["entidad_emisora"] == "Organismo declarado"
    assert data["credencial_presente"] is False
    assert {s["nombre"] for s in data["especialidades"]} == {"Tributario", "Finanzas"}
    assert any(s["id"] == ONE for s in data["catalogo_especialidades"])
    assert "archivo_credencial_url" not in data
    assert "approved_at" not in data

    relation_id = await session.scalar(
        text(
            "SELECT colaborador_especialidad_id FROM public.colaborador_especialidad "
            "WHERE colaborador_id=:id AND especialidad_id=:specialty"
        ),
        {"id": data["id"], "specialty": ONE},
    )
    removed = await client.patch(
        PATH,
        json={"especialidades": [specialty(TWO, True)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert removed.status_code == 200
    inactive = (
        (
            await session.execute(
                text(
                    "SELECT activo,es_principal FROM public.colaborador_especialidad "
                    "WHERE colaborador_especialidad_id=:id"
                ),
                {"id": relation_id},
            )
        )
        .mappings()
        .one()
    )
    assert dict(inactive) == {"activo": False, "es_principal": False}
    restored = await client.patch(
        PATH,
        json={"especialidades": [specialty(ONE, True, 7)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert restored.status_code == 200
    assert (
        await session.scalar(
            text(
                "SELECT colaborador_especialidad_id FROM public.colaborador_especialidad "
                "WHERE colaborador_id=:id AND especialidad_id=:specialty AND activo"
            ),
            {"id": data["id"], "specialty": ONE},
        )
        == relation_id
    )
    before = await session.scalar(
        text("SELECT count(*) FROM public.auditoria_cambio WHERE usuario_id=:id"), {"id": user_id}
    )
    repeated = await client.patch(
        PATH,
        json={"especialidades": [specialty(ONE, True, 7)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert repeated.status_code == 200
    assert (
        await session.scalar(
            text("SELECT count(*) FROM public.auditoria_cambio WHERE usuario_id=:id"),
            {"id": user_id},
        )
        == before
    )
    reread = (await client.get(PATH)).json()
    assert reread["especialidades"][0]["especialidad_id"] == ONE
    assert reread["especialidades"][0]["anios_experiencia"] == 7


@pytest.mark.asyncio
async def test_invalid_specialty_sets_never_partially_update_profile(
    own_specialty_client: tuple,
) -> None:
    client, csrf, session, user_id = own_specialty_client
    invalid_sets = [
        [],
        [specialty(ONE, False)],
        [specialty(ONE, True), specialty(TWO, True)],
        [specialty(ONE, True), specialty(ONE, False)],
        [specialty(str(uuid.uuid4()), True)],
        [specialty("not-a-uuid", True)],
        [specialty(ONE, True, -1)],
        [specialty(ONE, True, 121)],
        [specialty(ONE, True, True)],
        [specialty(ONE, True, 1.5)],
        [specialty(ONE, True, "7")],
        [{**specialty(ONE, True), "colaborador_id": str(uuid.uuid4())}],
        [{**specialty(ONE, True), "activo": True}],
        [{**specialty(ONE, True), "es_principal": "true"}],
        None,
        [specialty(ONE, True)] * 51,
    ]
    for values in invalid_sets:
        response = await client.patch(
            PATH,
            json={"nombres": "No debe persistir", "especialidades": values},
            headers={"X-CSRF-Token": csrf},
        )
        assert response.status_code == 422, response.text
    assert (
        await session.scalar(
            text("SELECT nombres FROM public.usuario WHERE usuario_id=:id"), {"id": user_id}
        )
        == "Ada"
    )
    assert (
        await session.scalar(
            text("SELECT count(*) FROM public.auditoria_cambio WHERE usuario_id=:id"),
            {"id": user_id},
        )
        == 0
    )


@pytest.mark.asyncio
async def test_inactive_catalog_specialties_are_not_assignable(own_specialty_client: tuple) -> None:
    client, csrf, session, _ = own_specialty_client
    catalog_id = uuid.uuid4()
    await session.execute(
        text(
            "INSERT INTO public.especialidad_profesional "
            "(especialidad_id,codigo,nombre,activo) VALUES (:id,:code,'No disponible',false)"
        ),
        {"id": catalog_id, "code": f"TEST_{catalog_id}"},
    )
    await session.commit()
    try:
        response = await client.patch(
            PATH,
            json={"especialidades": [specialty(str(catalog_id), True)]},
            headers={"X-CSRF-Token": csrf},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "SPECIALTY_UNAVAILABLE"
        catalog = (await client.get(PATH)).json()["catalogo_especialidades"]
        assert all(item["id"] != str(catalog_id) for item in catalog)
    finally:
        await session.execute(
            text("DELETE FROM public.especialidad_profesional WHERE especialidad_id=:id"),
            {"id": catalog_id},
        )
        await session.commit()


@pytest.mark.asyncio
async def test_credential_pair_validation_uses_merged_state_and_allows_clearing(
    own_specialty_client: tuple,
) -> None:
    client, csrf, _, _ = own_specialty_client
    headers = {"X-CSRF-Token": csrf}
    incomplete = await client.patch(PATH, json={"numero_licencia": "123"}, headers=headers)
    assert incomplete.status_code == 422
    assert incomplete.json()["error"]["code"] == "CREDENTIAL_INCOMPLETE"
    saved = await client.patch(
        PATH, json={"numero_licencia": "123", "entidad_emisora": "Entidad"}, headers=headers
    )
    assert saved.status_code == 200
    changed = await client.patch(PATH, json={"numero_licencia": "456"}, headers=headers)
    assert changed.status_code == 200
    assert changed.json()["entidad_emisora"] == "Entidad"
    assert (
        await client.patch(PATH, json={"numero_licencia": None}, headers=headers)
    ).status_code == 422
    cleared = await client.patch(
        PATH, json={"numero_licencia": None, "entidad_emisora": None}, headers=headers
    )
    assert cleared.status_code == 200
    assert cleared.json()["numero_licencia"] is None
    assert cleared.json()["entidad_emisora"] is None


@pytest.mark.asyncio
async def test_concurrent_specialty_replacements_each_commit_a_consistent_set(
    own_specialty_client: tuple,
) -> None:
    client, csrf, session, user_id = own_specialty_client
    responses = await asyncio.gather(
        client.patch(
            PATH, json={"especialidades": [specialty(ONE, True)]}, headers={"X-CSRF-Token": csrf}
        ),
        client.patch(
            PATH, json={"especialidades": [specialty(TWO, True)]}, headers={"X-CSRF-Token": csrf}
        ),
    )
    assert [response.status_code for response in responses] == [200, 200]
    rows = (
        (
            await session.execute(
                text(
                    "SELECT e.especialidad_id,e.es_principal "
                    "FROM public.colaborador_especialidad e "
                    "JOIN public.colaborador c USING (colaborador_id) "
                    "WHERE c.usuario_id=:id AND e.activo"
                ),
                {"id": user_id},
            )
        )
        .mappings()
        .all()
    )
    assert len(rows) == 1
    assert rows[0]["es_principal"] is True
    assert str(rows[0]["especialidad_id"]) in {ONE, TWO}


@pytest.mark.asyncio
async def test_database_rejects_two_active_principals_even_when_api_is_bypassed(
    own_specialty_client: tuple,
) -> None:
    _, _, session, user_id = own_specialty_client
    collaborator_id = await session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": user_id},
    )
    insert = text(
        "INSERT INTO public.colaborador_especialidad "
        "(colaborador_id,especialidad_id,es_principal) VALUES (:id,:specialty,true)"
    )
    await session.execute(insert, {"id": collaborator_id, "specialty": ONE})
    await session.commit()
    with pytest.raises(IntegrityError):
        async with session.begin_nested():
            await session.execute(insert, {"id": collaborator_id, "specialty": TWO})


@pytest.mark.asyncio
async def test_legacy_incomplete_credentials_do_not_block_unrelated_edits_or_reveal_files(
    own_specialty_client: tuple,
) -> None:
    client, csrf, session, user_id = own_specialty_client
    await session.execute(
        text(
            "UPDATE public.colaborador SET numero_licencia='LEGACY',entidad_emisora=NULL,"
            "archivo_credencial_url='private-do-not-reveal' WHERE usuario_id=:id"
        ),
        {"id": user_id},
    )
    await session.commit()
    result = await client.patch(
        PATH, json={"nombres": "Otra edición"}, headers={"X-CSRF-Token": csrf}
    )
    assert result.status_code == 200
    assert result.json()["numero_licencia"] == "LEGACY"
    assert result.json()["credencial_presente"] is True
    assert "private-do-not-reveal" not in result.text
    for payload in (
        {"numero_licencia": "x" * 101, "entidad_emisora": "Entidad"},
        {"numero_licencia": "123", "entidad_emisora": "x" * 181},
        {"numero_licencia": " ", "entidad_emisora": "Entidad"},
        {"numero_licencia": 123, "entidad_emisora": "Entidad"},
        {"numero_licencia": "123", "entidad_emisora": True},
        {"credencial_presente": True},
    ):
        invalid = await client.patch(PATH, json=payload, headers={"X-CSRF-Token": csrf})
        assert invalid.status_code == 422


@pytest.mark.asyncio
async def test_specialty_migration_roundtrip_rejects_legacy_duplicates_without_rewriting_them(
    own_specialty_client: tuple,
    migrated_database: str,
) -> None:
    _, _, session, user_id = own_specialty_client
    config = alembic_config(migrated_database)
    collaborator_id = await session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": user_id},
    )
    await session.commit()
    try:
        command.downgrade(config, "0021_collaborator_activation")
        for identity in (ONE, TWO):
            await session.execute(
                text(
                    "INSERT INTO public.colaborador_especialidad "
                    "(colaborador_id,especialidad_id,es_principal) VALUES (:id,:specialty,true)"
                ),
                {"id": collaborator_id, "specialty": identity},
            )
        await session.commit()
        with pytest.raises(RuntimeError, match="Reconcile duplicate"):
            command.upgrade(config, "head")
        assert (
            await session.scalar(
                text(
                    "SELECT count(*) FROM public.colaborador_especialidad "
                    "WHERE colaborador_id=:id AND activo AND es_principal"
                ),
                {"id": collaborator_id},
            )
            == 2
        )
        await session.execute(
            text(
                "DELETE FROM public.colaborador_especialidad "
                "WHERE colaborador_id=:id AND especialidad_id=:specialty"
            ),
            {"id": collaborator_id, "specialty": TWO},
        )
        await session.commit()
        command.upgrade(config, "head")
        assert (
            await session.scalar(
                text("SELECT to_regclass('public.uq_collaborator_active_principal')")
            )
            is not None
        )
    finally:
        await session.rollback()
        await session.execute(
            text("DELETE FROM public.colaborador_especialidad WHERE colaborador_id=:id"),
            {"id": collaborator_id},
        )
        await session.commit()
        command.upgrade(config, "head")
