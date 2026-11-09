"""Cabeceras de seguridad en todas las respuestas, incluidos los errores."""

import pytest

from app.core.config import Settings
from tests.conftest import api_client

PRODUCTION = {
    "_env_file": None,
    "environment": "production",
    "database_url": "postgresql://safe_app:x@db:5432/safe",
    "cors_origins": ["https://app.safe.ec"],
    "mfa_encryption_key": "test-only-key-that-is-at-least-32-characters-long",
    "upload_storage_backend": "s3",
    "upload_s3_bucket": "safe-private-test",
    "clamd_host": "clamav-test.internal",
    "payment_provider": "NONE",
    "email_backend": "smtp",
    "smtp_host": "smtp.example.org",
    "email_from": "no-reply@example.org",
}


@pytest.mark.parametrize(
    ("header", "expected"),
    [
        ("x-content-type-options", "nosniff"),
        ("x-frame-options", "DENY"),
        ("referrer-policy", "no-referrer"),
        ("cross-origin-opener-policy", "same-origin"),
        ("cross-origin-resource-policy", "same-origin"),
    ],
)
async def test_baseline_headers_are_always_present(header: str, expected: str) -> None:
    async with api_client(Settings(_env_file=None)) as client:
        response = await client.get("/api/v1/health")

    assert response.headers[header] == expected


async def test_error_responses_also_carry_the_headers() -> None:
    """Un 404 sigue siendo una respuesta que un navegador interpreta."""
    async with api_client(Settings(_env_file=None)) as client:
        response = await client.get("/api/v1/no-existe")

    assert response.status_code == 404
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"


async def test_api_responses_forbid_being_rendered_or_embedded() -> None:
    async with api_client(Settings(_env_file=None)) as client:
        response = await client.get("/api/v1/health")

    csp = response.headers["content-security-policy"]
    assert "default-src 'none'" in csp
    assert "frame-ancestors 'none'" in csp


async def test_interactive_docs_keep_working_without_the_api_csp() -> None:
    """La CSP de la API rompería Swagger UI, que carga scripts de un CDN."""
    async with api_client(Settings(_env_file=None)) as client:
        response = await client.get("/docs")

    assert response.status_code == 200
    assert "content-security-policy" not in response.headers
    assert response.headers["x-content-type-options"] == "nosniff"


async def test_hsts_is_only_sent_outside_local() -> None:
    async with api_client(Settings(_env_file=None)) as client:
        local = await client.get("/api/v1/health")
    assert "strict-transport-security" not in local.headers

    async with api_client(Settings(**PRODUCTION)) as client:  # type: ignore[arg-type]
        production = await client.get("/api/v1/health")

    hsts = production.headers["strict-transport-security"]
    assert "max-age=" in hsts
    assert "includeSubDomains" in hsts


async def test_server_banner_is_not_advertised() -> None:
    """Anunciar el servidor y su versión solo ayuda a quien busca exploits."""
    async with api_client(Settings(_env_file=None)) as client:
        response = await client.get("/api/v1/health")

    assert "x-powered-by" not in response.headers
