"""Contrato del healthcheck: forma estable y sin filtrar configuración sensible."""

import pytest

from app.core.config import Settings
from tests.conftest import api_client


async def test_health_returns_stable_payload() -> None:
    settings = Settings(_env_file=None)
    async with api_client(settings) as client:
        response = await client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "environment": "local",
        "version": settings.version,
    }


async def test_health_is_mounted_under_the_configured_prefix() -> None:
    async with api_client(Settings(_env_file=None)) as client:
        assert (await client.get("/health")).status_code == 404


async def test_openapi_docs_are_disabled_in_production() -> None:
    production = Settings(
        _env_file=None,
        environment="production",
        payment_provider="NONE",
        email_backend="smtp",
        smtp_host="smtp.example.org",
        email_from="no-reply@example.org",
        database_url="postgresql://safe_app:x@127.0.0.1:5432/safe_prod",
        cors_origins=["https://app.safe.ec"],
        mfa_encryption_key="test-only-key-that-is-at-least-32-characters-long",
        upload_storage_backend="s3",
        upload_s3_bucket="safe-private-test",
        clamd_host="clamav-test.internal",
    )
    async with api_client(production) as client:
        assert (await client.get("/docs")).status_code == 404
        assert (await client.get("/openapi.json")).status_code == 404


@pytest.mark.parametrize("path", ["/docs", "/openapi.json"])
async def test_openapi_docs_are_available_locally(path: str) -> None:
    async with api_client(Settings(_env_file=None)) as client:
        assert (await client.get(path)).status_code == 200
