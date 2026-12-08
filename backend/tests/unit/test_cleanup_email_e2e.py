"""Safety boundaries for cleanup of synthetic browser E2E accounts."""

import pytest

from scripts.cleanup_email_e2e import validate_cleanup_target
from tests.conftest import reset_public_schema
from tests.e2e.run_collaborator_browser import validate_browser_fixture_target


@pytest.mark.parametrize(
    ("database", "environment", "host"),
    [
        ("safe_dev", "local", None),
        ("safe_test", "local", "127.0.0.1"),
        ("safe_test", "test", "::1"),
    ],
)
def test_cleanup_accepts_only_named_loopback_test_databases(
    database: str, environment: str, host: str | None
) -> None:
    validate_cleanup_target(database, environment, host)


@pytest.mark.parametrize(
    ("database", "environment"),
    [
        ("safe_dev", "test"),
        ("safe_test", "production"),
        ("safe_prod", "production"),
        ("customer_data", "local"),
    ],
)
def test_cleanup_rejects_unapproved_targets(database: str, environment: str) -> None:
    with pytest.raises(
        SystemExit,
        match=(
            "Solo se permite limpiar en safe_dev/local o safe_test/local o "
            "safe_test/test en loopback"
        ),
    ):
        validate_cleanup_target(database, environment, "127.0.0.1")


@pytest.mark.parametrize(
    ("database", "environment", "host"),
    [("safe_test", "local", "database.example.net"), ("safe_dev", "local", "db.internal")],
)
def test_cleanup_rejects_remote_hosts(database: str, environment: str, host: str) -> None:
    with pytest.raises(SystemExit, match="loopback"):
        validate_cleanup_target(database, environment, host)


@pytest.mark.parametrize("host", [None, "127.0.0.1"])
def test_browser_fixtures_accept_only_local_disposable_databases(host: str | None) -> None:
    validate_browser_fixture_target("safe_test", "local", host)


@pytest.mark.parametrize("database", ["safe_dev", "customer_data", "safe_test_backup", ""])
def test_browser_fixtures_reject_non_disposable_databases(database: str) -> None:
    with pytest.raises(RuntimeError, match="base desechable"):
        validate_browser_fixture_target(database, "local", "127.0.0.1")


@pytest.mark.parametrize("environment", ["test", "staging", "production"])
def test_browser_fixtures_reject_non_local_environments(environment: str) -> None:
    with pytest.raises(RuntimeError, match="local environment"):
        validate_browser_fixture_target("safe_test", environment, "127.0.0.1")


@pytest.mark.parametrize("host", ["remote-db", "db.internal"])
def test_browser_fixtures_reject_remote_hosts(host: str) -> None:
    with pytest.raises(RuntimeError, match="loopback"):
        validate_browser_fixture_target("safe_test", "local", host)


def test_schema_reset_refuses_a_development_url_before_connecting() -> None:
    with pytest.raises(RuntimeError, match="base desechable"):
        reset_public_schema("postgresql://nobody@127.0.0.1:1/safe_dev")
