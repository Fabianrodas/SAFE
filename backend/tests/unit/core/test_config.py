"""Settings deben venir del entorno con prefijo SAFE_ y bloquear debug en producción."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings, get_settings


def test_defaults_are_local_and_not_debug() -> None:
    settings = Settings(_env_file=None)

    assert settings.environment == "local"
    assert settings.debug is False
    assert settings.api_v1_prefix == "/api/v1"


def test_reads_environment_with_safe_prefix(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SAFE_ENVIRONMENT", "staging")
    monkeypatch.setenv("SAFE_DEBUG", "true")

    settings = Settings(_env_file=None)

    assert settings.environment == "staging"
    assert settings.debug is True


def test_unknown_environment_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="produccion")  # type: ignore[arg-type]


def test_production_cannot_run_with_debug_enabled() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="production", debug=True)


def test_production_disables_interactive_docs() -> None:
    assert Settings(_env_file=None, environment="production").docs_enabled is False
    assert Settings(_env_file=None, environment="local").docs_enabled is True


def test_get_settings_is_cached() -> None:
    get_settings.cache_clear()
    assert get_settings() is get_settings()
