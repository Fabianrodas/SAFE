"""Safety and account contract tests for the local demo seeder."""

import asyncio
from types import SimpleNamespace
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
        ("colaborador-vacio@safe.ec", "ColaboradorSAFE2026!", "COLABORADOR"),
        ("admin@safe.ec", "AdministradorSAFE2026!", "ADMIN"),
    ]


class FakeResult:
    def __init__(self, rows=(), value=None):
        self.rows = rows
        self.value = value

    def all(self):
        return self.rows

    def scalar_one_or_none(self):
        return self.value


class AccountInsertSession:
    def __init__(self, existing_ids):
        self.existing_ids = existing_ids
        self.inserted_accounts = []

    async def execute(self, statement, params=None):
        sql = str(statement)
        if "SELECT lower(correo),usuario_id" in sql:
            return FakeResult(list(self.existing_ids.items()))
        if "SELECT codigo,rol_id FROM public.rol" in sql:
            return FakeResult([(role, uuid4()) for role in ("EMPRESA", "COLABORADOR", "ADMIN")])
        if "INSERT INTO public.usuario" in sql:
            self.inserted_accounts.append(params)
            return FakeResult(value=params["id"])
        raise AssertionError(f"Consulta inesperada: {sql}")


def test_insert_accounts_creates_only_accounts_missing_from_a_partial_seed() -> None:
    empty_account_emails = {"empresa-vacia@safe.ec", "colaborador-vacio@safe.ec"}
    existing_ids = {
        account.email: uuid4()
        for account in DEMO_ACCOUNTS
        if account.email not in empty_account_emails
    }
    session = AccountInsertSession(existing_ids)

    account_ids, admin_secret = asyncio.run(
        seed_demo.insert_accounts(session, SimpleNamespace(mfa_encryption_key=None))
    )

    assert [row["email"] for row in session.inserted_accounts] == [
        account.email for account in DEMO_ACCOUNTS if account.email in empty_account_emails
    ]
    assert account_ids["colaborador@safe.ec"] == existing_ids["colaborador@safe.ec"]
    assert empty_account_emails.issubset(account_ids)
    assert admin_secret is None


def test_insert_accounts_does_not_recreate_any_existing_demo_account() -> None:
    existing_ids = {account.email: uuid4() for account in DEMO_ACCOUNTS}
    session = AccountInsertSession(existing_ids)

    account_ids, admin_secret = asyncio.run(
        seed_demo.insert_accounts(session, SimpleNamespace(mfa_encryption_key=None))
    )

    assert session.inserted_accounts == []
    assert account_ids == existing_ids
    assert admin_secret is None


def test_seed_creates_a_company_only_for_the_populated_company_account(monkeypatch) -> None:
    user_ids = {account.email: uuid4() for account in DEMO_ACCOUNTS}
    created_company_users = []
    created_collaborator_users = []

    async def fake_insert_accounts(_session, _settings):
        return user_ids, "demo-admin-secret"

    async def fake_insert_company(_session, user_id):
        created_company_users.append(user_id)
        return uuid4()

    async def fake_insert_collaborator(_session, _user_id):
        created_collaborator_users.append(_user_id)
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
    assert created_collaborator_users == [user_ids["colaborador@safe.ec"]]
    assert user_ids["colaborador-vacio@safe.ec"] not in created_collaborator_users


def test_demo_holiday_calendar_passes_admin_validation() -> None:
    from datetime import date

    from app.modules.obligations.calendar import holiday_calendar_validation_error

    calendar = seed_demo.demo_holiday_calendar()

    assert (
        holiday_calendar_validation_error(
            calendar, effective_from=date(2026, 1, 1), effective_until=date(2027, 12, 31)
        )
        is None
    )
    assert "PICHINCHA|QUITO" in calendar["localidades_cubiertas"]
