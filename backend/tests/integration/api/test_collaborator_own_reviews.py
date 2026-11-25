"""The collaborator can read their own reviews without marketplace access."""

from uuid import uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from scripts.seed_demo import DEMO_ACCOUNTS, reset_runtime_data, seed
from tests.conftest import api_client


async def test_collaborator_can_read_only_their_own_reviews(
    migrated_database: str, db_session: AsyncSession
) -> None:
    try:
        await seed(db_session, Settings())
        await db_session.commit()
        settings = Settings(
            database_url=migrated_database,
            test_database_url=migrated_database,
        )
        collaborator = next(account for account in DEMO_ACCOUNTS if account.role == "COLABORADOR")

        async with api_client(settings) as client:
            csrf_response = await client.get("/api/v1/security/csrf-token")
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": collaborator.email, "password": collaborator.password},
                headers={"X-CSRF-Token": csrf_response.json()["csrf_token"]},
            )
            assert login.status_code == 200

            profile = await client.get("/api/v1/collaborators/me/profile")
            assert profile.status_code == 200
            professional_id = profile.json()["id"]

            own_reviews = await client.get(
                f"/api/v1/marketplace/professionals/{professional_id}/reviews?page_size=24"
            )
            assert own_reviews.status_code == 200
            assert own_reviews.json()["total"] == 3
            assert {item["calificacion"] for item in own_reviews.json()["items"]} == {4, 5}

            other_profile = await client.get(f"/api/v1/marketplace/professionals/{uuid4()}/reviews")
            assert other_profile.status_code == 403
    finally:
        await db_session.rollback()
        await reset_runtime_data(db_session)
        await db_session.commit()
