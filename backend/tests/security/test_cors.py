"""CORS con credenciales: allowlist explícita, nunca comodín.

Con `allow_credentials=True` un comodín permitiría que cualquier sitio leyera
respuestas autenticadas del usuario, así que la configuración lo prohíbe.
"""

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from tests.conftest import api_client

PERMITIDO = "http://localhost:5173"
AJENO = "https://sitio-atacante.example"


def local_settings(**extra: object) -> Settings:
    return Settings(_env_file=None, **extra)  # type: ignore[arg-type]


async def test_allowed_origin_can_read_the_response_with_credentials() -> None:
    async with api_client(local_settings()) as client:
        response = await client.get("/api/v1/health", headers={"Origin": PERMITIDO})

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == PERMITIDO
    assert response.headers["access-control-allow-credentials"] == "true"


async def test_unknown_origin_gets_no_cors_grant() -> None:
    async with api_client(local_settings()) as client:
        response = await client.get("/api/v1/health", headers={"Origin": AJENO})

    assert "access-control-allow-origin" not in response.headers


async def test_preflight_is_answered_for_an_allowed_origin() -> None:
    async with api_client(local_settings()) as client:
        response = await client.options(
            "/api/v1/health",
            headers={
                "Origin": PERMITIDO,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type,x-csrf-token",
            },
        )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == PERMITIDO
    allowed_headers = response.headers["access-control-allow-headers"].lower()
    assert "x-csrf-token" in allowed_headers
    assert "content-type" in allowed_headers


async def test_preflight_is_refused_for_an_unknown_origin() -> None:
    async with api_client(local_settings()) as client:
        response = await client.options(
            "/api/v1/health",
            headers={"Origin": AJENO, "Access-Control-Request-Method": "POST"},
        )

    assert "access-control-allow-origin" not in response.headers


async def test_request_id_is_readable_by_the_browser() -> None:
    """Sin `expose_headers`, el frontend no puede leer el id para reportar un error."""
    async with api_client(local_settings()) as client:
        response = await client.get("/api/v1/health", headers={"Origin": PERMITIDO})

    assert "x-request-id" in response.headers["access-control-expose-headers"].lower()


def test_wildcard_origin_is_rejected_by_configuration() -> None:
    with pytest.raises(ValidationError, match="comodín"):
        Settings(_env_file=None, cors_origins=["*"])


def test_origins_accept_a_comma_separated_string() -> None:
    settings = Settings(_env_file=None, cors_origins="http://localhost:5173, http://127.0.0.1:5173")

    assert settings.cors_origins == ["http://localhost:5173", "http://127.0.0.1:5173"]


def test_production_requires_explicit_https_origins() -> None:
    base = {
        "_env_file": None,
        "environment": "production",
        "database_url": "postgresql://safe_app:x@db:5432/safe",
        "mfa_encryption_key": "test-only-key-that-is-at-least-32-characters-long",
        "upload_storage_backend": "s3",
        "upload_s3_bucket": "safe-private-test",
        "clamd_host": "clamav-test.internal",
        "payment_provider": "NONE",
        "email_backend": "smtp",
        "smtp_host": "smtp.example.org",
        "email_from": "no-reply@example.org",
    }

    with pytest.raises(ValidationError, match="SAFE_CORS_ORIGINS"):
        Settings(**base, cors_origins=[])  # type: ignore[arg-type]

    with pytest.raises(ValidationError, match="https"):
        Settings(**base, cors_origins=["http://app.safe.ec"])  # type: ignore[arg-type]

    aceptado = Settings(**base, cors_origins=["https://app.safe.ec"])  # type: ignore[arg-type]
    assert aceptado.cors_origins == ["https://app.safe.ec"]
