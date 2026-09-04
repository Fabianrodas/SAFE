"""Contrato del healthcheck: forma estable y sin filtrar configuración sensible."""

import httpx
import pytest

from app.core.config import Settings
from app.main import create_app


def client_for(settings: Settings) -> httpx.AsyncClient:
    app = create_app(settings)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")


async def test_health_returns_stable_payload() -> None:
    settings = Settings(_env_file=None)
    async with client_for(settings) as client:
        response = await client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "environment": "local",
        "version": settings.version,
    }


async def test_health_is_mounted_under_the_configured_prefix() -> None:
    async with client_for(Settings(_env_file=None)) as client:
        assert (await client.get("/health")).status_code == 404


async def test_openapi_docs_are_disabled_in_production() -> None:
    async with client_for(Settings(_env_file=None, environment="production")) as client:
        assert (await client.get("/docs")).status_code == 404
        assert (await client.get("/openapi.json")).status_code == 404


@pytest.mark.parametrize("path", ["/docs", "/openapi.json"])
async def test_openapi_docs_are_available_locally(path: str) -> None:
    async with client_for(Settings(_env_file=None)) as client:
        assert (await client.get(path)).status_code == 200
