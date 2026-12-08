"""Contrato de login, sesión opaca, restauración /auth/me y logout."""

import uuid
from datetime import UTC, datetime
from hashlib import sha256

import pytest
from argon2 import PasswordHasher, Type
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client

VALID_CREDENTIAL = "CorrectHorseBattery123!"
HASHER = PasswordHasher(type=Type.ID)


async def create_user(
    session: AsyncSession, *, verified: bool = True, role_code: str = "EMPRESA"
) -> tuple[uuid.UUID, str]:
    email = f"sesion-{uuid.uuid4()}@example.org"
    role_id = await session.scalar(
        text("SELECT rol_id FROM public.rol WHERE codigo=:code"), {"code": role_code}
    )
    user_id = await session.scalar(
        text(
            "INSERT INTO public.usuario "
            "(rol_id,nombres,apellidos,correo,password_hash,correo_verificado) "
            "VALUES (:role,'Eva','Sesión',:email,:password,:verified) RETURNING usuario_id"
        ),
        {
            "role": role_id,
            "email": email,
            "password": HASHER.hash(VALID_CREDENTIAL),
            "verified": verified,
        },
    )
    await session.commit()
    return user_id, email


async def cleanup_user(session: AsyncSession, user_id: uuid.UUID) -> None:
    await session.execute(
        text(
            "DELETE FROM public.pago p USING public.suscripcion s "
            "WHERE p.suscripcion_id=s.suscripcion_id AND s.usuario_id=:id"
        ),
        {"id": user_id},
    )
    await session.execute(
        text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id OR usuario_id=:id"),
        {"id": user_id},
    )
    await session.execute(
        text("DELETE FROM public.log_sistema WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.execute(
        text("DELETE FROM public.sesion_usuario WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.execute(text("DELETE FROM public.usuario WHERE usuario_id=:id"), {"id": user_id})
    await session.commit()


async def csrf_token(client) -> str:
    response = await client.get("/api/v1/security/csrf-token")
    assert response.status_code == 200
    return response.json()["csrf_token"]


async def test_login_creates_opaque_remembered_session_and_me_restores_identity(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            token = await csrf_token(client)
            response = await client.post(
                "/api/v1/auth/login",
                json={"correo": email.upper(), "password": VALID_CREDENTIAL, "recordarme": True},
                headers={"X-CSRF-Token": token},
            )

            assert response.status_code == 200
            assert response.json()["user"]["email"] == email
            assert response.json()["user"]["role"] == "EMPRESA"
            assert "password_hash" not in response.text
            cookie = response.cookies.get("safe_session")
            assert cookie and cookie not in response.text
            assert response.cookies.get("safe_csrf") != token
            assert "httponly" in response.headers["set-cookie"].lower()
            assert "max-age=1209600" in response.headers["set-cookie"].lower()

            stored = await db_session.execute(
                text(
                    "SELECT token_hash, recordarme, fecha_expiracion, revocada "
                    "FROM public.sesion_usuario WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
            token_hash, remember, expires_at, revoked = stored.one()
            assert token_hash == sha256(cookie.encode()).hexdigest()
            assert remember is True
            assert 13 <= (expires_at - datetime.now(UTC)).days <= 14
            assert revoked is False

            me = await client.get("/api/v1/auth/me")
            assert me.status_code == 200
            assert me.json()["user"]["email"] == email
            assert me.json()["user"]["profile_state"] == "SIN_EMPRESA"
            assert me.json()["user"]["active_company_id"] is None
            assert me.json()["user"]["permissions"] == []
    finally:
        await cleanup_user(db_session, user_id)


async def test_login_rejects_missing_csrf_and_unverified_email_without_session(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, verified=False)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            missing_csrf = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
            )
            csrf = await csrf_token(client)
            unverified = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )

        assert missing_csrf.status_code == 403
        assert missing_csrf.json()["error"]["code"] == "CSRF_TOKEN_MISSING"
        assert unverified.status_code == 403
        assert unverified.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"
        assert "safe_session" not in unverified.cookies
    finally:
        await cleanup_user(db_session, user_id)


async def test_invalid_credentials_do_not_enumerate_accounts(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            headers = {"X-CSRF-Token": csrf}
            known = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": "WrongPassword123!", "recordarme": False},
                headers=headers,
            )
            unknown = await client.post(
                "/api/v1/auth/login",
                json={
                    "correo": f"unknown-{uuid.uuid4()}@example.org",
                    "password": "WrongPassword123!",
                    "recordarme": False,
                },
                headers=headers,
            )

        assert known.status_code == unknown.status_code == 401
        assert known.json()["error"]["code"] == unknown.json()["error"]["code"]
        assert known.json()["error"]["message"] == unknown.json()["error"]["message"]
    finally:
        await cleanup_user(db_session, user_id)


async def test_logout_revokes_session_and_replay_is_unauthenticated(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            cookie = login.cookies.get("safe_session")
            csrf = login.cookies.get("safe_csrf")
            logout = await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
            me = await client.get("/api/v1/auth/me")
            replay = await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})

        assert logout.status_code == 204
        assert "max-age=0" in logout.headers["set-cookie"].lower()
        assert me.status_code == 401
        assert replay.status_code == 401
        row = await db_session.execute(
            text("SELECT fecha_cierre, revocada FROM public.sesion_usuario WHERE token_hash=:hash"),
            {"hash": sha256(cookie.encode()).hexdigest()},
        )
        closed_at, revoked = row.one()
        assert closed_at is not None
        assert revoked is True
    finally:
        await cleanup_user(db_session, user_id)


async def test_session_fixation_is_rejected_and_unauthenticated_me_is_401(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get("/api/v1/auth/me")
            client.cookies.set("safe_session", "attacker-chosen-cookie-value")
            csrf = await csrf_token(client)
            response = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )

        issued = response.cookies.get("safe_session")
        assert anonymous.status_code == 401
        assert response.status_code == 200
        assert issued != "attacker-chosen-cookie-value"
        assert issued and len(issued) >= 40
        count = await db_session.scalar(
            text("SELECT count(*) FROM public.sesion_usuario WHERE usuario_id=:id"),
            {"id": user_id},
        )
        assert count == 1
    finally:
        await cleanup_user(db_session, user_id)


async def test_logout_requires_csrf_and_expired_session_cannot_be_restored(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            token_hash = sha256(login.cookies["safe_session"].encode()).hexdigest()
            missing_csrf = await client.post("/api/v1/auth/logout")
            assert missing_csrf.status_code == 403
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario "
                    "SET fecha_expiracion=now()-interval '1 second' WHERE token_hash=:hash"
                ),
                {"hash": token_hash},
            )
            await db_session.commit()
            expired = await client.get("/api/v1/auth/me")

        assert expired.status_code == 401
        assert expired.json()["error"]["code"] == "UNAUTHENTICATED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.parametrize("recordarme,expected_max_age", [(False, None), (True, "1209600")])
async def test_session_cookie_duration_matches_remember_policy(
    migrated_database: str,
    db_session: AsyncSession,
    recordarme: bool,
    expected_max_age: str | None,
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            response = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": recordarme},
                headers={"X-CSRF-Token": csrf},
            )
        assert response.status_code == 200
        cookie_header = response.headers["set-cookie"].lower()
        if expected_max_age is None:
            assert "max-age=" not in cookie_header
        else:
            assert f"max-age={expected_max_age}" in cookie_header
    finally:
        await cleanup_user(db_session, user_id)


async def test_login_racing_a_password_change_gets_no_valid_session(
    migrated_database: str, db_session: AsyncSession
) -> None:
    """IDN-03: el login verificó el hash viejo mientras otro cambio aún no confirmaba."""
    import asyncio

    from sqlalchemy.ext.asyncio import create_async_engine

    from tests.conftest import to_async_url

    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    engine = create_async_engine(to_async_url(migrated_database))
    try:
        async with api_client(settings) as client, engine.connect() as change:
            token = await csrf_token(client)
            # Un cambio de contraseña en curso: fila bloqueada y hash nuevo sin confirmar.
            await change.execute(
                text("SELECT 1 FROM public.usuario WHERE usuario_id=:id FOR UPDATE"),
                {"id": user_id},
            )
            await change.execute(
                text("UPDATE public.usuario SET password_hash=:hash WHERE usuario_id=:id"),
                {"hash": HASHER.hash("OtherHorseBattery456!"), "id": user_id},
            )
            login = asyncio.create_task(
                client.post(
                    "/api/v1/auth/login",
                    json={"correo": email, "password": VALID_CREDENTIAL},
                    headers={"X-CSRF-Token": token},
                )
            )
            await asyncio.sleep(1.5)
            assert not login.done(), "el login debe esperar al cambio en curso"
            await change.commit()
            response = await login

        assert response.status_code == 401
        assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"
    finally:
        await engine.dispose()
        await cleanup_user(db_session, user_id)
