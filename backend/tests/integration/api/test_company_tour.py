"""El tour no persiste ni altera datos de empresa."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_management import _cleanup_company_and_user
from tests.integration.api.test_company_registration import _login, _registration_payload


async def test_tour_is_marked_read_only_and_rejects_mutations(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            unauthenticated = await client.get("/api/v1/tour/company-demo")
            csrf = await _login(client, email)
            tour = await client.get("/api/v1/tour/company-demo")
            mutations = [
                await client.request(
                    method,
                    "/api/v1/tour/company-demo",
                    json={"nombre_comercial": "No debe persistir"},
                    headers={"X-CSRF-Token": csrf},
                )
                for method in ("POST", "PUT", "PATCH", "DELETE")
            ]
        assert tour.status_code == 200, tour.text
        assert unauthenticated.status_code == 401
        assert tour.json() == {
            "mode": "TOUR",
            "is_demo": True,
            "read_only": True,
            "dataset": "frontend/src/portal/data/semilla-portal.ts",
            "notice": "Datos ficticios de referencia; no representan una empresa real.",
        }
        assert [response.status_code for response in mutations] == [405, 405, 405, 405]
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
            )
            == 0
        )
    finally:
        await cleanup_user(db_session, user_id)


async def test_tour_is_unavailable_after_company_registration(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            registered = await client.post(
                "/api/v1/companies",
                json=await _registration_payload(db_session),
                headers={"X-CSRF-Token": csrf},
            )
            tour = await client.get("/api/v1/tour/company-demo")
        assert registered.status_code == 201, registered.text
        assert tour.status_code == 409
        assert tour.json()["error"]["code"] == "COMPANY_ALREADY_REGISTERED"
    finally:
        await _cleanup_company_and_user(db_session, user_id)
