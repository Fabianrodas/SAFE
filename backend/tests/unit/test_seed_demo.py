"""Safety and account contract tests for the local demo seeder."""

import asyncio
from uuid import uuid4

import pytest

import scripts.seed_demo as seed_demo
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
        ("empresa-vacia@safe.ec", "EmpresaSAFE2026!", "EMPRESA"),
        ("colaborador@safe.ec", "ColaboradorSAFE2026!", "COLABORADOR"),
        ("admin@safe.ec", "AdministradorSAFE2026!", "ADMIN"),
    ]


def test_seed_creates_a_company_only_for_the_populated_company_account(monkeypatch) -> None:
    user_ids = {account.email: uuid4() for account in DEMO_ACCOUNTS}
    created_company_users = []

    async def fake_insert_accounts(_session, _settings):
        return user_ids, "demo-admin-secret"

    async def fake_insert_company(_session, user_id):
        created_company_users.append(user_id)
        return uuid4()

    async def fake_insert_collaborator(_session, _user_id):
        return uuid4()

    async def fake_insert_billing(_session, _user_id):
        return uuid4()

    async def fake_noop(*_args):
        return None

    monkeypatch.setattr(seed_demo, "insert_accounts", fake_insert_accounts)
    monkeypatch.setattr(seed_demo, "insert_company", fake_insert_company)
    monkeypatch.setattr(seed_demo, "insert_collaborator", fake_insert_collaborator)
    monkeypatch.setattr(seed_demo, "insert_billing", fake_insert_billing)
    monkeypatch.setattr(seed_demo, "insert_pending_application", fake_noop)
    monkeypatch.setattr(seed_demo, "insert_legal_acceptances", fake_noop)
    monkeypatch.setattr(seed_demo, "seed_financial_records", fake_noop)
    monkeypatch.setattr(seed_demo, "seed_simulation", fake_noop)
    monkeypatch.setattr(seed_demo, "seed_obligations", fake_noop)
    monkeypatch.setattr(seed_demo, "seed_marketplace", fake_noop)
    monkeypatch.setattr(seed_demo, "seed_notifications_and_preferences", fake_noop)
    monkeypatch.setattr(seed_demo, "seed_admin_workspace", fake_noop)

    assert asyncio.run(seed_demo.seed(None, None)) == "demo-admin-secret"
    assert created_company_users == [user_ids["empresa@safe.ec"]]
    assert user_ids["empresa-vacia@safe.ec"] not in created_company_users
