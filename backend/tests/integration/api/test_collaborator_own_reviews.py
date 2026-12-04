"""The collaborator can read their own reviews without marketplace access."""

from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import VALID_CREDENTIAL
from tests.integration.api.test_marketplace_reservations import _prepared_marketplace
from tests.integration.api.test_marketplace_search import _add_published_review


@pytest.mark.asyncio
async def test_collaborator_can_read_only_their_own_reviews(
    migrated_database: str, db_session: AsyncSession
) -> None:
    async with _prepared_marketplace(migrated_database, db_session) as fixture:
        professional_id = fixture["professional_id"]
        company_id = fixture["company_id"]
        user_id = fixture["profiles"][0][0]
        for rating in (4, 5, 5):
            await _add_published_review(
                db_session,
                company_id=company_id,
                collaborator_id=professional_id,
                rating=rating,
            )

        email = await db_session.scalar(
            text("SELECT correo FROM public.usuario WHERE usuario_id=:user_id"),
            {"user_id": user_id},
        )
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as client:
            csrf_response = await client.get("/api/v1/security/csrf-token")
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL},
                headers={"X-CSRF-Token": csrf_response.json()["csrf_token"]},
            )
            assert login.status_code == 200

            own_reviews = await client.get(
                f"/api/v1/marketplace/professionals/{professional_id}/reviews?page_size=24"
            )
            assert own_reviews.status_code == 200
            assert own_reviews.json()["total"] == 3
            assert {item["calificacion"] for item in own_reviews.json()["items"]} == {4, 5}

            other_profile = await client.get(f"/api/v1/marketplace/professionals/{uuid4()}/reviews")
            assert other_profile.status_code == 403
