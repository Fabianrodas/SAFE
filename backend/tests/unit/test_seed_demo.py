"""Safety and account contract tests for the local demo seeder."""

import pytest

from scripts.seed_demo import DEMO_ACCOUNTS, validate_seed_target


@pytest.mark.parametrize(
    ("target", "database", "environment", "host"),
    [
        ("dev", "safe_dev", "local", "127.0.0.1"),
        ("dev", "safe_dev", "local", "localhost"),
        ("test", "safe_test", "local", "::1"),
        ("test", "safe_test", "test", "127.0.0.1"),
    ],
)
def test_seed_target_accepts_only_expected_local_databases(
    target: str, database: str, environment: str, host: str
) -> None:
    validate_seed_target(target, database, environment, host)


@pytest.mark.parametrize(
    ("target", "database", "environment", "host"),
    [
        ("dev", "safe_test", "local", "127.0.0.1"),
        ("test", "safe_dev", "local", "127.0.0.1"),
        ("dev", "safe_prod", "production", "127.0.0.1"),
        ("test", "safe_test", "production", "127.0.0.1"),
        ("dev", "safe_dev", "local", "db.example.net"),
        ("test", "safe_test", "local", "192.0.2.10"),
    ],
)
def test_seed_target_rejects_wrong_database_environment_or_remote_host(
    target: str, database: str, environment: str, host: str
) -> None:
    with pytest.raises(SystemExit, match="safe_dev|safe_test|loopback"):
        validate_seed_target(target, database, environment, host)


def test_seed_target_rejects_hostaddr_rerouting() -> None:
    with pytest.raises(SystemExit, match="hostaddr"):
        validate_seed_target(
            "dev",
            "safe_dev",
            "local",
            "127.0.0.1",
            query_params={"hostaddr": "192.0.2.10"},
        )


def test_demo_credentials_match_requested_accounts() -> None:
    assert [(account.email, account.password, account.role) for account in DEMO_ACCOUNTS] == [
        ("empresa@safe.ec", "EmpresaSAFE2026!", "EMPRESA"),
        ("colaborador@safe.ec", "ColaboradorSAFE2026!", "COLABORADOR"),
        ("admin@safe.ec", "AdministradorSAFE2026!", "ADMIN"),
    ]
