"""Contratos de recuperación segura de cuenta."""

import uuid
from hashlib import sha256

from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)


class CapturingEmailAdapter:
    def __init__(self) -> None:
        self.messages: list[dict[str, str]] = []

    async def send_verification(self, *, email: str, token: str) -> None:
        self.messages.append({"kind": "verification", "email": email, "token": token})

    async def send_password_reset(self, *, email: str, token: str) -> None:
        self.messages.append({"kind": "password_reset", "email": email, "token": token})


def configure_email(adapter: CapturingEmailAdapter):
    def configure(app: FastAPI) -> None:
        app.state.email_adapter = adapter

    return configure


async def test_forgot_password_is_anti_enumeration_and_stores_only_token_hash(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    adapter = CapturingEmailAdapter()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings, configure_email(adapter)) as client:
            csrf = await csrf_token(client)
            headers = {"X-CSRF-Token": csrf}
            known = await client.post(
                "/api/v1/auth/password/forgot",
                json={"correo": email},
                headers=headers,
            )
            unknown = await client.post(
                "/api/v1/auth/password/forgot",
                json={"correo": f"missing-{uuid.uuid4()}@example.org"},
                headers=headers,
            )

        assert known.status_code == unknown.status_code == 202
        assert known.json() == unknown.json() == {"accepted": True}
        assert len(adapter.messages) == 1
        message = adapter.messages[0]
        assert message["kind"] == "password_reset"
        assert message["email"] == email
        assert message["token"] not in known.text
        saved_hash = await db_session.scalar(
            text(
                "SELECT token_hash FROM public.token_usuario "
                "WHERE usuario_id=:id AND tipo='RECUPERACION_PASSWORD' AND used_at IS NULL"
            ),
            {"id": user_id},
        )
        assert saved_hash == sha256(message["token"].encode()).hexdigest()
    finally:
        await cleanup_user(db_session, user_id)


async def test_password_reset_is_single_use_and_revokes_all_existing_sessions(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    adapter = CapturingEmailAdapter()
    settings = Settings(_env_file=None, database_url=migrated_database)
    RESET_CREDENTIAL = "AnotherSecurePassword456!"
    try:
        async with api_client(settings, configure_email(adapter)) as client:
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": True},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            session_cookie_hash = sha256(login.cookies["safe_session"].encode()).hexdigest()

            csrf = await csrf_token(client)
            forgot = await client.post(
                "/api/v1/auth/password/forgot",
                json={"correo": email},
                headers={"X-CSRF-Token": csrf},
            )
            assert forgot.status_code == 202
            token = adapter.messages[0]["token"]

            csrf = await csrf_token(client)
            reset = await client.post(
                "/api/v1/auth/password/reset",
                json={"token": token, "password": RESET_CREDENTIAL},
                headers={"X-CSRF-Token": csrf},
            )
            replay = await client.post(
                "/api/v1/auth/password/reset",
                json={"token": token, "password": "ThirdSecurePassword789!"},
                headers={"X-CSRF-Token": csrf},
            )
            old_session = await client.get("/api/v1/auth/me")
            old_login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            csrf = await csrf_token(client)
            new_login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": RESET_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )

        assert reset.status_code == 204
        assert replay.status_code == 400
        assert replay.json()["error"]["code"] == "PASSWORD_RESET_TOKEN_INVALID"
        assert old_session.status_code == 401
        assert old_login.status_code == 401
        assert new_login.status_code == 200
        existing_session_revoked = await db_session.scalar(
            text("SELECT revocada FROM public.sesion_usuario WHERE token_hash=:hash"),
            {"hash": session_cookie_hash},
        )
        assert existing_session_revoked is True
    finally:
        await cleanup_user(db_session, user_id)


async def test_password_reset_rejects_expired_token(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    adapter = CapturingEmailAdapter()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings, configure_email(adapter)) as client:
            csrf = await csrf_token(client)
            await client.post(
                "/api/v1/auth/password/forgot",
                json={"correo": email},
                headers={"X-CSRF-Token": csrf},
            )
            token = adapter.messages[0]["token"]
            await db_session.execute(
                text(
                    "UPDATE public.token_usuario SET created_at=now()-interval '1 day', "
                    "expires_at=now()-interval '1 second' "
                    "WHERE token_hash=:hash"
                ),
                {"hash": sha256(token.encode()).hexdigest()},
            )
            await db_session.commit()
            csrf = await csrf_token(client)
            expired = await client.post(
                "/api/v1/auth/password/reset",
                json={"token": token, "password": "AnotherSecurePassword456!"},
                headers={"X-CSRF-Token": csrf},
            )

        assert expired.status_code == 400
        assert expired.json()["error"]["code"] == "PASSWORD_RESET_TOKEN_INVALID"
    finally:
        await cleanup_user(db_session, user_id)


async def test_change_password_requires_current_secret_and_revokes_current_session(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    next_credential = "UpdatedPassword456!"
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            csrf = login.cookies["safe_csrf"]
            wrong_current = await client.post(
                "/api/v1/account/password/change",
                json={"current_password": "WrongPassword123!", "new_password": next_credential},
                headers={"X-CSRF-Token": csrf},
            )
            changed = await client.post(
                "/api/v1/account/password/change",
                json={"current_password": VALID_CREDENTIAL, "new_password": next_credential},
                headers={"X-CSRF-Token": csrf},
            )
            no_longer_authenticated = await client.get("/api/v1/auth/me")
            new_csrf = await csrf_token(client)
            old_login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": new_csrf},
            )
            new_login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": next_credential, "recordarme": False},
                headers={"X-CSRF-Token": new_csrf},
            )

        assert wrong_current.status_code == 401
        assert wrong_current.json()["error"]["code"] == "CURRENT_PASSWORD_INVALID"
        assert changed.status_code == 204
        assert no_longer_authenticated.status_code == 401
        assert old_login.status_code == 401
        assert new_login.status_code == 200
    finally:
        await cleanup_user(db_session, user_id)


async def _pending_reset_link(client, adapter: CapturingEmailAdapter, email: str) -> str:
    forgot = await client.post(
        "/api/v1/auth/password/forgot",
        json={"correo": email},
        headers={"X-CSRF-Token": await csrf_token(client)},
    )
    assert forgot.status_code == 202
    return adapter.messages[-1]["token"]


async def _login(client, email: str) -> str:
    login = await client.post(
        "/api/v1/auth/login",
        json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
        headers={"X-CSRF-Token": await csrf_token(client)},
    )
    assert login.status_code == 200
    return login.cookies["safe_csrf"]


async def test_change_password_invalidates_pending_reset_links(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    adapter = CapturingEmailAdapter()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings, configure_email(adapter)) as client:
            token = await _pending_reset_link(client, adapter, email)
            csrf = await _login(client, email)
            changed = await client.post(
                "/api/v1/account/password/change",
                json={"current_password": VALID_CREDENTIAL, "new_password": "UpdatedPassword456!"},
                headers={"X-CSRF-Token": csrf},
            )
            reset = await client.post(
                "/api/v1/auth/password/reset",
                json={"token": token, "password": "AttackerPassword789!"},
                headers={"X-CSRF-Token": await csrf_token(client)},
            )

        assert changed.status_code == 204
        assert reset.status_code == 400
        assert reset.json()["error"]["code"] == "PASSWORD_RESET_TOKEN_INVALID"
    finally:
        await cleanup_user(db_session, user_id)


async def test_email_change_invalidates_links_sent_to_the_previous_address(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    adapter = CapturingEmailAdapter()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings, configure_email(adapter)) as client:
            token = await _pending_reset_link(client, adapter, email)
            csrf = await _login(client, email)
            changed = await client.patch(
                "/api/v1/account",
                json={"correo": f"new-{uuid.uuid4()}@example.org", "password": VALID_CREDENTIAL},
                headers={"X-CSRF-Token": csrf},
            )
            reset = await client.post(
                "/api/v1/auth/password/reset",
                json={"token": token, "password": "AttackerPassword789!"},
                headers={"X-CSRF-Token": await csrf_token(client)},
            )

        assert changed.status_code == 200, changed.text
        assert reset.status_code == 400
        pending = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.token_usuario "
                "WHERE usuario_id=:id AND used_at IS NULL AND tipo<>'VERIFICACION_CORREO'"
            ),
            {"id": user_id},
        )
        assert pending == 0
    finally:
        await cleanup_user(db_session, user_id)
