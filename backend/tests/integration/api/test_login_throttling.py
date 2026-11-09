"""PROD-18: fuerza bruta sobre el login.

Los fallos ya se registraban para alertas, pero nunca frenaban al atacante.
Ahora una cuenta (exista o no) y una IP quedan limitadas tras varios fallos.
"""

import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_LOGIN = "/api/v1/auth/login"


def _settings(url: str, *, per_account: int = 3, per_ip: int = 50) -> Settings:
    return Settings(
        _env_file=None,
        database_url=url,
        cookie_secure_override=False,
        login_max_failures_per_account=per_account,
        login_max_failures_per_ip=per_ip,
    )


async def _attempt(client, csrf: str, email: str, password: str):
    return await client.post(
        _LOGIN,
        json={"correo": email, "password": password, "recordarme": False},
        headers={"X-CSRF-Token": csrf},
    )


@pytest.mark.asyncio
async def test_account_is_throttled_after_repeated_failures_even_with_the_right_password(
    migrated_database: str, db_session: AsyncSession
) -> None:
    victim_id, victim = await create_user(db_session)
    bystander_id, bystander = await create_user(db_session)
    try:
        async with api_client(_settings(migrated_database)) as client:
            csrf = await csrf_token(client)
            statuses = [
                (await _attempt(client, csrf, victim, "Wrong-Password-1!")).status_code
                for _ in range(3)
            ]
            assert statuses == [401, 401, 401]
            blocked = await _attempt(client, csrf, victim, VALID_CREDENTIAL)
            assert blocked.status_code == 429
            assert blocked.json()["error"]["code"] == "LOGIN_RATE_LIMITED"
            assert 1 <= int(blocked.headers["retry-after"]) <= 900
            # Otra cuenta desde la misma IP no queda afectada por el límite de cuenta.
            other = await _attempt(client, csrf, bystander, VALID_CREDENTIAL)
            assert other.status_code == 200, other.text
    finally:
        await cleanup_user(db_session, victim_id)
        await cleanup_user(db_session, bystander_id)


@pytest.mark.asyncio
async def test_unknown_accounts_are_throttled_the_same_way(migrated_database: str) -> None:
    """Responder distinto revelaría qué correos existen."""
    ghost = f"no-existe-{uuid.uuid4()}@example.org"
    async with api_client(_settings(migrated_database)) as client:
        csrf = await csrf_token(client)
        statuses = [
            (await _attempt(client, csrf, ghost, "Wrong-Password-1!")).status_code for _ in range(4)
        ]
    assert statuses == [401, 401, 401, 429]


@pytest.mark.asyncio
async def test_case_and_spacing_do_not_reset_the_account_counter(migrated_database: str) -> None:
    base = f"variante-{uuid.uuid4()}@example.org"
    async with api_client(_settings(migrated_database)) as client:
        csrf = await csrf_token(client)
        for variant in (base, base.upper(), f"  {base}"):
            await _attempt(client, csrf, variant, "Wrong-Password-1!")
        blocked = await _attempt(client, csrf, base.title(), "Wrong-Password-1!")
    assert blocked.status_code == 429


@pytest.mark.asyncio
async def test_password_spraying_from_one_ip_is_throttled(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    try:
        async with api_client(_settings(migrated_database, per_account=10, per_ip=4)) as client:
            csrf = await csrf_token(client)
            for _ in range(4):
                response = await _attempt(
                    client, csrf, f"spray-{uuid.uuid4()}@example.org", "Wrong-Password-1!"
                )
                assert response.status_code == 401
            blocked = await _attempt(client, csrf, email, VALID_CREDENTIAL)
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "LOGIN_RATE_LIMITED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_successful_login_resets_the_account_counter(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    try:
        async with api_client(_settings(migrated_database)) as client:
            csrf = await csrf_token(client)
            for _ in range(2):
                await _attempt(client, csrf, email, "Wrong-Password-1!")
            assert (await _attempt(client, csrf, email, VALID_CREDENTIAL)).status_code == 200
            csrf = client.cookies.get("safe_csrf", csrf)
            for _ in range(2):
                assert (await _attempt(client, csrf, email, "Wrong-Password-1!")).status_code == 401
            assert (await _attempt(client, csrf, email, VALID_CREDENTIAL)).status_code == 200
    finally:
        await cleanup_user(db_session, user_id)


def test_thresholds_are_configurable_and_bounded() -> None:
    defaults = Settings(_env_file=None)
    assert defaults.login_max_failures_per_account == 10
    assert defaults.login_max_failures_per_ip == 50
    with pytest.raises(ValueError):
        Settings(_env_file=None, login_max_failures_per_account=0)
