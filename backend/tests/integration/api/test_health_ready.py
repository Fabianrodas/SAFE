"""Readiness real contra PostgreSQL y degradación honesta cuando la DB no responde."""

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client


async def test_ready_reports_ok_against_the_real_database(migrated_database: str) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    async with api_client(settings) as client:
        response = await client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "database": "ok", "schema": "ok"}


async def test_ready_reports_503_when_the_schema_is_behind(
    migrated_database: str, db_session: AsyncSession
) -> None:
    head = await db_session.scalar(text("SELECT version_num FROM public.alembic_version"))
    await db_session.execute(text("UPDATE public.alembic_version SET version_num='0001_old'"))
    await db_session.commit()
    try:
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as client:
            response = await client.get("/api/v1/health/ready")
    finally:
        await db_session.execute(
            text("UPDATE public.alembic_version SET version_num=:head"), {"head": head}
        )
        await db_session.commit()

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DATABASE_SCHEMA_OUTDATED"


async def test_ready_reports_503_when_the_database_is_unreachable() -> None:
    unreachable = "postgresql://safe_app:wrong@127.0.0.1:5432/does_not_exist"
    async with api_client(Settings(_env_file=None, database_url=unreachable)) as client:
        response = await client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"


async def test_ready_reports_503_when_no_database_is_configured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("SAFE_DATABASE_URL", raising=False)
    async with api_client(Settings(_env_file=None)) as client:
        response = await client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DATABASE_NOT_CONFIGURED"


async def test_shallow_health_still_works_without_a_database() -> None:
    """El liveness no debe depender de PostgreSQL."""
    async with api_client(Settings(_env_file=None)) as client:
        assert (await client.get("/api/v1/health")).status_code == 200
