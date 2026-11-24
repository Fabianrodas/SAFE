"""Contratos de perfil, preferencias y activacion MFA con TOTP."""

import asyncio
import base64
import hashlib
import hmac
import struct
import time
import uuid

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

MFA_KEY = "mfa-integration-test-key-with-32-bytes-minimum"


def totp(secret: str, timestamp: int | None = None) -> str:
    counter = int((timestamp if timestamp is not None else time.time()) // 30)
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    binary = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return f"{binary % 1_000_000:06d}"


async def test_account_and_preferences_are_scoped_to_authenticated_user(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous_account = await client.get("/api/v1/account")
            anonymous_preferences = await client.get("/api/v1/account/preferences")
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            account = await client.get("/api/v1/account")
            preferences = await client.get("/api/v1/account/preferences")
            csrf = login.cookies["safe_csrf"]
            missing_csrf = await client.patch(
                "/api/v1/account/preferences",
                json={"notificaciones_correo": False},
            )
            updated_preferences = await client.patch(
                "/api/v1/account/preferences",
                json={
                    "notificaciones_correo": False,
                    "frecuencia_resumen": "MENSUAL",
                },
                headers={"X-CSRF-Token": csrf},
            )
            csrf = updated_preferences.cookies.get("safe_csrf", csrf)
            updated_account = await client.patch(
                "/api/v1/account",
                json={"nombres": "Eva María", "ciudad": "Quito"},
                headers={"X-CSRF-Token": csrf},
            )
            mass_assignment = await client.patch(
                "/api/v1/account",
                json={"rol_id": str(uuid.uuid4()), "mfa_habilitado": True},
                headers={"X-CSRF-Token": csrf},
            )

        assert anonymous_account.status_code == anonymous_preferences.status_code == 401
        assert account.json()["email"] == email
        assert preferences.json() == {
            "notificaciones_internas": True,
            "notificaciones_correo": True,
            "recordatorios_tributarios": True,
            "notificaciones_contacto": True,
            "notificaciones_suscripcion": True,
            "frecuencia_resumen": "SEMANAL",
            "modo_guiado": True,
        }
        assert missing_csrf.status_code == 403
        assert updated_preferences.status_code == 200
        assert updated_preferences.json()["notificaciones_correo"] is False
        assert updated_preferences.json()["frecuencia_resumen"] == "MENSUAL"
        assert updated_account.status_code == 200
        assert updated_account.json()["nombres"] == "Eva María"
        assert updated_account.json()["ciudad"] == "Quito"
        assert mass_assignment.status_code == 422
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.preferencia_usuario WHERE usuario_id=:id"),
                {"id": user_id},
            )
            == 1
        )
    finally:
        await cleanup_user(db_session, user_id)


async def test_totp_enrollment_requires_valid_code_and_login_cannot_bypass_mfa(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        mfa_encryption_key=MFA_KEY,
    )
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
            setup = await client.post(
                "/api/v1/account/mfa/setup",
                json={"password": VALID_CREDENTIAL},
                headers={"X-CSRF-Token": csrf},
            )
            assert setup.status_code == 200
            secret = setup.json()["secret"]
            assert setup.json()["otpauth_uri"].startswith("otpauth://totp/SAFE:")
            stored = await db_session.execute(
                text(
                    "SELECT mfa_secret_enc, mfa_habilitado FROM public.usuario WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
            encrypted_secret, enabled = stored.one()
            assert encrypted_secret
            assert secret.encode() not in encrypted_secret
            assert enabled is False

            bad_code = await client.post(
                "/api/v1/account/mfa/enable",
                json={"code": "000000"},
                headers={"X-CSRF-Token": csrf},
            )
            current_step = int(time.time() // 30)
            valid_code = totp(secret, current_step * 30)
            enabled_response = await client.post(
                "/api/v1/account/mfa/enable",
                json={"code": valid_code},
                headers={"X-CSRF-Token": csrf},
            )

            csrf = await csrf_token(client)
            bypass = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            wrong_code = await client.post(
                "/api/v1/auth/login",
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                    "mfa_code": "000000",
                },
                headers={"X-CSRF-Token": csrf},
            )
            await asyncio.sleep(max(0, (current_step + 1) * 30 + 0.1 - time.time()))
            valid_login_code = totp(secret)
            mfa_login = await client.post(
                "/api/v1/auth/login",
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                    "mfa_code": valid_login_code,
                },
                headers={"X-CSRF-Token": csrf},
            )
            csrf = mfa_login.cookies.get("safe_csrf", csrf)
            replayed_code = await client.post(
                "/api/v1/auth/login",
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                    "mfa_code": valid_login_code,
                },
                headers={"X-CSRF-Token": csrf},
            )

        assert bad_code.status_code == 401
        assert bad_code.json()["error"]["code"] == "MFA_INVALID_CODE"
        assert bad_code.json()["error"]["message"] == "El código de autenticación no es válido."
        assert enabled_response.status_code == 204
        assert bypass.status_code == 403
        assert bypass.json()["error"]["code"] == "MFA_CODE_REQUIRED"
        assert bypass.json()["error"]["message"] == "Ingresa el código de autenticación."
        assert wrong_code.status_code == 401
        assert wrong_code.json()["error"]["code"] == "MFA_INVALID_CODE"
        assert wrong_code.json()["error"]["message"] == "El código de autenticación no es válido."
        assert mfa_login.status_code == 200
        assert mfa_login.json()["user"]["mfa_enabled"] is True
        assert replayed_code.status_code == 401
        assert replayed_code.json()["error"]["code"] == "MFA_INVALID_CODE"
        assert replayed_code.json()["error"]["message"] == (
            "El código de autenticación no es válido."
        )
    finally:
        await cleanup_user(db_session, user_id)
