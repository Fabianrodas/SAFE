"""Settings deben venir del entorno con prefijo SAFE_ y bloquear debug en producción."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings, get_settings

PRODUCTION = {
    "_env_file": None,
    "environment": "production",
    "payment_provider": "NONE",
    "email_backend": "smtp",
    "smtp_host": "smtp.example.org",
    "email_from": "no-reply@example.org",
    "database_url": "postgresql://safe_app:x@db:5432/safe_prod",
    "cors_origins": ["https://app.safe.ec"],
    "mfa_encryption_key": "test-only-key-that-is-at-least-32-characters-long",
    "upload_storage_backend": "s3",
    "upload_s3_bucket": "safe-private-test",
    "clamd_host": "clamav-test.internal",
}


def test_defaults_are_local_and_not_debug() -> None:
    settings = Settings(_env_file=None)

    assert settings.environment == "local"
    assert settings.debug is False
    assert settings.api_v1_prefix == "/api/v1"
    assert settings.collaborator_activation_ttl_minutes == 1440

    with pytest.raises(ValidationError):
        Settings(_env_file=None, collaborator_activation_ttl_minutes=1441)


def test_reads_environment_with_safe_prefix(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SAFE_ENVIRONMENT", "staging")
    monkeypatch.setenv("SAFE_DEBUG", "true")
    monkeypatch.setenv("SAFE_DATABASE_URL", "postgresql://safe_app:x@127.0.0.1:5432/s")
    monkeypatch.setenv("SAFE_CORS_ORIGINS", "https://staging.safe.ec")
    monkeypatch.setenv("SAFE_UPLOAD_STORAGE_BACKEND", "s3")
    monkeypatch.setenv("SAFE_UPLOAD_S3_BUCKET", "safe-private-staging")
    monkeypatch.setenv("SAFE_CLAMD_HOST", "clamav-staging.internal")
    monkeypatch.setenv("SAFE_PAYMENT_PROVIDER", "NONE")
    monkeypatch.setenv("SAFE_EMAIL_BACKEND", "smtp")
    monkeypatch.setenv("SAFE_SMTP_HOST", "smtp.example.org")
    monkeypatch.setenv("SAFE_EMAIL_FROM", "no-reply@example.org")
    monkeypatch.setenv(
        "SAFE_MFA_ENCRYPTION_KEY", "test-only-key-that-is-at-least-32-characters-long"
    )

    settings = Settings(_env_file=None)

    assert settings.environment == "staging"
    assert settings.debug is True
    assert settings.database_url == "postgresql://safe_app:x@127.0.0.1:5432/s"
    assert settings.cors_origins == ["https://staging.safe.ec"]


def test_unknown_environment_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="produccion")  # type: ignore[arg-type]


def test_production_cannot_run_with_debug_enabled() -> None:
    with pytest.raises(ValidationError):
        Settings(**PRODUCTION, debug=True)  # type: ignore[arg-type]


def test_production_disables_interactive_docs() -> None:
    assert Settings(**PRODUCTION).docs_enabled is False  # type: ignore[arg-type]
    assert Settings(_env_file=None, environment="local").docs_enabled is True


def test_staging_requires_private_object_storage_and_malware_scanner() -> None:
    staging = {
        **PRODUCTION,
        "environment": "staging",
        "payment_provider": "NONE",
        "email_backend": "smtp",
        "smtp_host": "smtp.example.org",
        "email_from": "no-reply@example.org",
        "upload_storage_backend": "s3",
        "upload_s3_bucket": "safe-private-staging",
        "clamd_host": "clamav.internal",
    }
    configured = Settings(**staging)  # type: ignore[arg-type]
    assert configured.upload_storage_backend == "s3"
    assert configured.clamd_host == "clamav.internal"

    for missing in (
        {"upload_storage_backend": "local"},
        {"upload_s3_bucket": None},
        {"clamd_host": None},
    ):
        with pytest.raises(ValidationError):
            Settings(**(staging | missing))  # type: ignore[arg-type]


def test_non_tls_s3_endpoint_is_rejected_outside_local_and_test() -> None:
    with pytest.raises(ValidationError, match="HTTPS"):
        Settings(
            **{
                **PRODUCTION,
                "upload_storage_backend": "s3",
                "upload_s3_bucket": "safe-private",
                "upload_s3_endpoint_url": "http://storage.internal",
                "clamd_host": "clamav.internal",
            }
        )  # type: ignore[arg-type]


def test_get_settings_is_cached() -> None:
    get_settings.cache_clear()
    assert get_settings() is get_settings()


def test_database_url_is_optional_locally_but_required_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("SAFE_DATABASE_URL", raising=False)
    assert Settings(_env_file=None).database_url is None

    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            payment_provider="NONE",
            email_backend="smtp",
            smtp_host="smtp.example.org",
            email_from="no-reply@example.org",
            cors_origins=["https://app.safe.ec"],
        )


def test_production_disables_mock_and_external_payment_providers() -> None:
    with pytest.raises(ValidationError, match="cobros están deshabilitados"):
        Settings(
            _env_file=None,
            environment="production",
            payment_provider="SAFE_MOCK",
            database_url="postgresql://safe_app:x@db:5432/safe_prod",
            cors_origins=["https://app.safe.ec"],
            mfa_encryption_key="x" * 32,
            upload_storage_backend="s3",
            upload_s3_bucket="safe-private",
            clamd_host="clamav.internal",
        )


def test_staging_disables_payment_collection() -> None:
    with pytest.raises(ValidationError, match="cobros están deshabilitados"):
        Settings(**(PRODUCTION | {"environment": "staging", "payment_provider": "SAFE_MOCK"}))


def test_unknown_payment_provider_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, payment_provider="EXTERNAL")  # type: ignore[arg-type]


def test_database_url_must_not_carry_a_driver() -> None:
    """El driver lo decide el código: la app usa asyncpg y Alembic psycopg."""
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None, database_url="postgresql+psycopg://safe_app:x@127.0.0.1:5432/safe_dev"
        )

    accepted = "postgresql://safe_app:x@127.0.0.1:5432/safe_dev"
    assert Settings(_env_file=None, database_url=accepted).database_url == accepted


def test_derived_urls_pick_the_right_driver_per_use() -> None:
    settings = Settings(_env_file=None, database_url="postgresql://safe_app:x@127.0.0.1:5432/d")

    assert settings.async_database_url() == "postgresql+asyncpg://safe_app:x@127.0.0.1:5432/d"
    assert settings.sync_database_url() == "postgresql+psycopg://safe_app:x@127.0.0.1:5432/d"


def test_require_database_url_fails_loudly_when_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SAFE_DATABASE_URL", raising=False)
    with pytest.raises(RuntimeError, match="SAFE_DATABASE_URL"):
        Settings(_env_file=None).require_database_url()


def test_blank_optional_endpoints_are_treated_as_unset() -> None:
    """Compose pasa `VAR=` como cadena vacía; no debe convertirse en un endpoint."""
    settings = Settings(
        _env_file=None,
        upload_s3_endpoint_url="",
        otlp_traces_endpoint="  ",
        clamd_host="",
    )
    assert settings.upload_s3_endpoint_url is None
    assert settings.otlp_traces_endpoint is None
    assert settings.clamd_host is None


def test_the_published_example_mfa_key_is_rejected() -> None:
    with pytest.raises(ValidationError, match="valor de ejemplo"):
        Settings(
            _env_file=None, mfa_encryption_key="GENERAR_CLAVE_ALEATORIA_DE_32_CARACTERES_O_MAS"
        )
