import pytest
from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import ConflictError, ServiceUnavailableError
from tests.conftest import api_client


def _routes(app: FastAPI) -> None:
    @app.get("/api/v1/_test/clamav")
    async def scanner_unavailable() -> None:
        raise ServiceUnavailableError("CLAMAV_UNAVAILABLE", "scanner unavailable")

    @app.get("/api/v1/_test/conflict")
    async def expected_conflict() -> None:
        raise ConflictError("REQUEST_STATE_CONFLICT", "invalid state")


@pytest.mark.asyncio
async def test_operational_5xx_creates_correlated_deduplicated_incident(
    migrated_database: str, db_session: AsyncSession
) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings, configure=_routes) as client:
            first = await client.get("/api/v1/_test/clamav")
            second = await client.get("/api/v1/_test/clamav")

        assert first.status_code == second.status_code == 503
        first_request_id = first.headers["x-request-id"]
        incidents = (
            await db_session.execute(
                text(
                    "SELECT incident.codigo_error,incident.modulo,incident.descripcion,"
                    "log.accion,log.modulo FROM public.incidencia incident "
                    "JOIN public.log_sistema log USING (log_id) "
                    "WHERE incident.codigo_error='CLAMAV_UNAVAILABLE' "
                    "AND incident.modulo='_test'"
                )
            )
        ).all()

        assert len(incidents) == 1
        assert first_request_id in incidents[0].descripcion
        assert "scanner unavailable" not in incidents[0].descripcion
        assert incidents[0].accion == "OPERATIONAL_HTTP_ERROR"
        assert incidents[0].modulo == "_test"
    finally:
        ids = (
            await db_session.execute(
                text(
                    "SELECT incident.incidencia_id,incident.log_id "
                    "FROM public.incidencia incident "
                    "WHERE incident.codigo_error='CLAMAV_UNAVAILABLE' "
                    "AND incident.modulo='_test'"
                )
            )
        ).all()
        if ids:
            await db_session.execute(
                text("DELETE FROM public.incidencia WHERE incidencia_id=ANY(:ids)"),
                {"ids": [row.incidencia_id for row in ids]},
            )
            await db_session.execute(
                text("DELETE FROM public.log_sistema WHERE log_id=ANY(:ids)"),
                {"ids": [row.log_id for row in ids if row.log_id is not None]},
            )
            await db_session.commit()


@pytest.mark.asyncio
async def test_expected_4xx_does_not_create_operational_incident(
    migrated_database: str, db_session: AsyncSession
) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    async with api_client(settings, configure=_routes) as client:
        response = await client.get("/api/v1/_test/conflict")

    assert response.status_code == 409
    count = await db_session.scalar(
        text("SELECT count(*) FROM public.incidencia WHERE modulo='_test'")
    )
    assert count == 0
