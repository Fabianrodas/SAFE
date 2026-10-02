"""Collaborator tutorial reads stay authenticated and audience-scoped."""

from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_collaborator_dashboard import _prepared_dashboard

_PATH = "/api/v1/collaborators/me/tutorials"


async def _insert_tutorials(
    session: AsyncSession, rows: list[tuple[UUID, str, str, str, int]]
) -> None:
    for tutorial_id, title, audience, state, order in rows:
        await session.execute(
            text(
                "INSERT INTO public.video_tutorial "
                "(video_tutorial_id,titulo,descripcion,categoria,audiencia,url_video,"
                "duracion_segundos,estado,orden_visualizacion) "
                "VALUES (:id,:title,'Tutorial description','Getting started',:audience,"
                "'   ',90,:state,:order)"
            ),
            {
                "id": tutorial_id,
                "title": title,
                "audience": audience,
                "state": state,
                "order": order,
            },
        )
    await session.commit()


async def _delete_tutorials(session: AsyncSession, ids: list[UUID]) -> None:
    await session.execute(
        text("DELETE FROM public.video_tutorial WHERE video_tutorial_id=ANY(:ids)"),
        {"ids": ids},
    )
    await session.commit()


async def test_collaborator_tutorials_require_session_and_return_only_published_audiences(
    migrated_database: str, db_session: AsyncSession
) -> None:
    ids = [uuid4() for _ in range(6)]
    rows = [
        (ids[0], "Collaborator", "COLABORADOR", "PUBLICADO", 1),
        (ids[1], "Everyone", "TODOS", "PUBLICADO", 2),
        (ids[2], "Draft", "COLABORADOR", "BORRADOR", 3),
        (ids[3], "Company", "EMPRESA", "PUBLICADO", 4),
        (ids[4], "Admin", "ADMINISTRADOR", "PUBLICADO", 5),
        (ids[5], "Hidden", "COLABORADOR", "OCULTO", 6),
    ]
    await _insert_tutorials(db_session, rows)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as anonymous:
            anonymous_response = await anonymous.get(_PATH)

        async with _prepared_dashboard(migrated_database, db_session) as fixture:
            collaborator_response = await fixture["client"].get(_PATH)
            company_response = await fixture["company_client"].get(_PATH)

        assert anonymous_response.status_code == 401
        assert collaborator_response.status_code == 200, collaborator_response.text
        assert company_response.status_code == 403
        assert company_response.json()["error"]["code"] == "COLLABORATOR_REQUIRED"
        tutorials = collaborator_response.json()
        assert [item["titulo"] for item in tutorials] == ["Collaborator", "Everyone"]
        assert {item["audiencia"] for item in tutorials} == {"COLABORADOR", "TODOS"}
        assert all(item["estado"] == "PUBLICADO" for item in tutorials)
        assert all(item["recurso_disponible"] is False for item in tutorials)
        assert all(item["url_video"] is None for item in tutorials)
    finally:
        await _delete_tutorials(db_session, ids)


async def test_collaborator_tutorial_catalog_is_capped_at_200(
    migrated_database: str, db_session: AsyncSession
) -> None:
    ids = [uuid4() for _ in range(201)]
    await _insert_tutorials(
        db_session,
        [
            (tutorial_id, f"Tutorial {index:03}", "COLABORADOR", "PUBLICADO", index)
            for index, tutorial_id in enumerate(ids)
        ],
    )
    try:
        async with _prepared_dashboard(migrated_database, db_session) as fixture:
            response = await fixture["client"].get(_PATH)
        assert response.status_code == 200, response.text
        items = response.json()
        assert len(items) == 200
        assert items[0]["titulo"] == "Tutorial 000"
        assert items[-1]["titulo"] == "Tutorial 199"
    finally:
        await _delete_tutorials(db_session, ids)
