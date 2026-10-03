"""Tutorial catalog is restricted to published tutorials for the company audience."""

from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import _login


async def _cleanup(session: AsyncSession, user_id, tutorial_ids: list) -> None:
    await session.execute(
        text("DELETE FROM public.video_tutorial WHERE video_tutorial_id=ANY(:ids)"),
        {"ids": tutorial_ids},
    )
    await session.commit()
    await cleanup_user(session, user_id)


async def test_tutorials_are_authenticated_and_only_published_company_content(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    tutorial_ids = [uuid4() for _ in range(5)]
    records = [
        (tutorial_ids[0], "Visible", "EMPRESA", "PUBLICADO", "https://media.example/visible"),
        (tutorial_ids[1], "Draft", "EMPRESA", "BORRADOR", "https://media.example/draft"),
        (
            tutorial_ids[2],
            "Collaborator",
            "COLABORADOR",
            "PUBLICADO",
            "https://media.example/other",
        ),
        (tutorial_ids[3], "No resource", "EMPRESA", "PUBLICADO", "   "),
        (
            tutorial_ids[4],
            "Shared with everyone",
            "TODOS",
            "PUBLICADO",
            "https://media.example/shared",
        ),
    ]
    for tutorial_id, title, audience, state, url in records:
        await db_session.execute(
            text(
                "INSERT INTO public.video_tutorial "
                "(video_tutorial_id,titulo,descripcion,categoria,audiencia,url_video,"
                "duracion_segundos,estado,orden_visualizacion) "
                "VALUES (:id,:title,'Description','Getting started',:audience,:url,90,:state,1)"
            ),
            {"id": tutorial_id, "title": title, "audience": audience, "url": url, "state": state},
        )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get("/api/v1/me/tutorials")
            await _login(client, email)
            response = await client.get("/api/v1/me/tutorials")
        assert anonymous.status_code == 401
        assert response.status_code == 200, response.text
        items = response.json()
        assert {item["titulo"] for item in items} == {
            "Visible",
            "No resource",
            "Shared with everyone",
        }
        shared = next(item for item in items if item["titulo"] == "Shared with everyone")
        assert shared["audiencia"] == "TODOS"
        unavailable = next(item for item in items if item["titulo"] == "No resource")
        assert unavailable["recurso_disponible"] is False
        assert unavailable["url_video"] is None
        assert all(item["estado"] == "PUBLICADO" for item in items)
    finally:
        await _cleanup(db_session, user_id, tutorial_ids)


async def test_non_company_role_cannot_read_company_tutorials(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    collaborator_role = await db_session.scalar(
        text("SELECT rol_id FROM public.rol WHERE codigo='COLABORADOR'")
    )
    await db_session.execute(
        text("UPDATE public.usuario SET rol_id=:role WHERE usuario_id=:id"),
        {"role": collaborator_role, "id": user_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            response = await client.get("/api/v1/me/tutorials")
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "TUTORIALS_FORBIDDEN"
    finally:
        await cleanup_user(db_session, user_id)
