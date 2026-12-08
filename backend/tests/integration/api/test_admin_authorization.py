"""Contratos API para permisos y step-up de sesiones administradoras."""

import asyncio
import time
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.identity.totp import hotp, new_secret, valid_totp_step
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

MFA_KEY = "mfa-integration-test-key-with-32-bytes-minimum"
ADMIN_READ_ENDPOINTS = (
    "/api/v1/admin/dashboard-metrics",
    "/api/v1/admin/financial-catalog",
    "/api/v1/admin/simulation-catalog",
    "/api/v1/admin/tutorials",
    f"/api/v1/admin/tutorials/{uuid4()}",
    "/api/v1/admin/communications",
    "/api/v1/admin/operations-audit",
    "/api/v1/admin/security-alerts",
    "/api/v1/admin/normative-catalog",
    "/api/v1/admin/plans",
    "/api/v1/admin/roles/permissions",
    "/api/v1/admin/me/authorization",
    "/api/v1/admin/management/users",
    "/api/v1/admin/management/companies",
    "/api/v1/admin/management/collaborators",
    "/api/v1/admin/applications",
    f"/api/v1/admin/applications/{uuid4()}",
    f"/api/v1/admin/applications/{uuid4()}/files/CV",
    "/api/v1/admin/deletion-requests",
)


async def seed_enabled_mfa(
    db_session: AsyncSession, user_id: UUID, *, secret: str | None = None
) -> str:
    mfa_secret = secret or new_secret()
    await db_session.execute(
        text(
            "UPDATE public.usuario SET mfa_secret_enc=pgp_sym_encrypt(:secret,:key), "
            "mfa_habilitado=true,mfa_last_used_step=NULL WHERE usuario_id=:id"
        ),
        {"id": user_id, "secret": mfa_secret, "key": MFA_KEY},
    )
    await db_session.commit()
    return mfa_secret


def current_totp(secret: str) -> str:
    return hotp(secret, int(time.time() // 30))


def invalid_totp(secret: str) -> str:
    return next(
        code
        for value in range(1_000_000)
        if valid_totp_step(secret, code := f"{value:06d}") is None
    )


async def test_admin_read_matrix_rejects_anonymous_and_non_admin_roles(
    migrated_database: str, db_session: AsyncSession
) -> None:
    settings = Settings(_env_file=None, database_url=migrated_database)
    async with api_client(settings) as client:
        anonymous = [await client.get(path) for path in ADMIN_READ_ENDPOINTS]

    assert all(response.status_code == 401 for response in anonymous)
    assert all(response.json()["error"]["code"] == "UNAUTHENTICATED" for response in anonymous)

    for role_code in ("EMPRESA", "COLABORADOR"):
        user_id, email = await create_user(db_session, role_code=role_code)
        try:
            async with api_client(settings) as client:
                csrf = await csrf_token(client)
                login = await client.post(
                    "/api/v1/auth/login",
                    json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                    headers={"X-CSRF-Token": csrf},
                )
                assert login.status_code == 200
                denied = [await client.get(path) for path in ADMIN_READ_ENDPOINTS]

            assert all(response.status_code == 403 for response in denied), role_code
            assert all(
                response.json()["error"]["code"] == "ADMIN_REQUIRED" for response in denied
            ), role_code
        finally:
            await cleanup_user(db_session, user_id)


async def wait_for_next_totp_step(consumed_step: int) -> None:
    deadline = time.monotonic() + 32
    while int(time.time() // 30) <= consumed_step:
        if time.monotonic() >= deadline:
            raise AssertionError("El reloj no avanzó al siguiente periodo TOTP.")
        await asyncio.sleep(0.05)


async def test_admin_authorization_rejects_anonymous_and_non_admin_sessions(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get("/api/v1/admin/me/authorization")
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied = await client.get("/api/v1/admin/me/authorization")

        assert anonymous.status_code == 401
        assert anonymous.json()["error"]["code"] == "UNAUTHENTICATED"
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_REQUIRED"
    finally:
        await cleanup_user(db_session, user_id)


async def test_admin_without_mfa_can_only_reach_own_enrollment_flow(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="ADMIN")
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
            assert login.json()["user"]["permissions"] == []
            csrf = login.cookies.get("safe_csrf", csrf)
            authorization = await client.get("/api/v1/admin/me/authorization")
            account = await client.get("/api/v1/account")
            setup = await client.post(
                "/api/v1/account/mfa/setup",
                json={"password": VALID_CREDENTIAL},
                headers={"X-CSRF-Token": csrf},
            )
            current_user = await client.get("/api/v1/auth/me")
            notifications = await client.get("/api/v1/notifications")
            read_notification = await client.patch(
                f"/api/v1/notifications/{uuid4()}/read", headers={"X-CSRF-Token": csrf}
            )
            process_reminders = await client.post(
                "/api/v1/notifications/reminders/process", headers={"X-CSRF-Token": csrf}
            )
            validate_ruc = await client.post(
                "/api/v1/catalogs/company-onboarding/validate-ruc",
                json={"ruc": "1790016919001"},
                headers={"X-CSRF-Token": csrf},
            )
            logout = await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})

        assert authorization.status_code == 403
        assert authorization.json()["error"]["code"] == "ADMIN_MFA_REQUIRED"
        assert account.status_code == 403
        assert account.json()["error"]["code"] == "ADMIN_MFA_REQUIRED"
        assert setup.status_code == 200
        assert "secret" in setup.json()
        assert current_user.status_code == 200
        assert current_user.json()["user"]["mfa_enabled"] is False
        for response in (notifications, read_notification, process_reminders, validate_ruc):
            assert response.status_code == 403
            assert response.json()["error"]["code"] == "ADMIN_MFA_REQUIRED"
        assert logout.status_code == 204
        assert (
            await db_session.scalar(
                text("SELECT mfa_habilitado FROM public.usuario WHERE usuario_id=:id"),
                {"id": user_id},
            )
            is False
        )
    finally:
        await cleanup_user(db_session, user_id)


async def test_admin_permission_is_loaded_from_current_role_mapping_each_request(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="ADMIN")
    secret = await seed_enabled_mfa(db_session, user_id)
    permission_id = await db_session.scalar(
        text("SELECT permiso_id FROM public.permiso WHERE codigo='ADMIN_ACCESS'")
    )
    role_id = await db_session.scalar(
        text("SELECT rol_id FROM public.usuario WHERE usuario_id=:id"), {"id": user_id}
    )
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        mfa_encryption_key=MFA_KEY,
    )
    role_permission_removed = False
    permission_disabled = False
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                    "mfa_code": current_totp(secret),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            assert permission_id is not None
            assert role_id is not None
            allowed = await client.get("/api/v1/admin/me/authorization")
            assert allowed.status_code == 200
            assert allowed.json()["permissions"] == ["ADMIN_ACCESS"]

            await db_session.execute(
                text("DELETE FROM public.rol_permiso WHERE rol_id=:r AND permiso_id=:p"),
                {"r": role_id, "p": permission_id},
            )
            await db_session.commit()
            role_permission_removed = True
            denied = await client.get("/api/v1/admin/me/authorization")
            refreshed_me = await client.get("/api/v1/auth/me")
            await db_session.execute(
                text(
                    "INSERT INTO public.rol_permiso (rol_id,permiso_id) VALUES (:r,:p) "
                    "ON CONFLICT (rol_id,permiso_id) DO NOTHING"
                ),
                {"r": role_id, "p": permission_id},
            )
            await db_session.commit()
            role_permission_removed = False
            await db_session.execute(
                text("UPDATE public.permiso SET activo=false WHERE permiso_id=:id"),
                {"id": permission_id},
            )
            await db_session.commit()
            permission_disabled = True
            inactive_permission = await client.get("/api/v1/admin/me/authorization")

        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_PERMISSION_REQUIRED"
        assert refreshed_me.status_code == 200
        assert refreshed_me.json()["user"]["permissions"] == []
        assert inactive_permission.status_code == 403
        assert inactive_permission.json()["error"]["code"] == "ADMIN_PERMISSION_REQUIRED"
    finally:
        if permission_disabled:
            await db_session.execute(
                text("UPDATE public.permiso SET activo=true WHERE permiso_id=:id"),
                {"id": permission_id},
            )
            await db_session.commit()
        if role_permission_removed:
            await db_session.execute(
                text(
                    "INSERT INTO public.rol_permiso (rol_id,permiso_id) VALUES (:r,:p) "
                    "ON CONFLICT (rol_id,permiso_id) DO NOTHING"
                ),
                {"r": role_id, "p": permission_id},
            )
            await db_session.commit()
        await cleanup_user(db_session, user_id)


async def test_admin_totp_login_starts_a_five_minute_session_step_up_window(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="ADMIN")
    secret = await seed_enabled_mfa(db_session, user_id)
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
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                    "mfa_code": current_totp(secret),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            authorization = await client.get("/api/v1/admin/me/authorization")

        assert authorization.status_code == 200
        assert authorization.json()["step_up_valid_until"] is not None
        step_up_at = await db_session.scalar(
            text("SELECT admin_step_up_at FROM public.sesion_usuario WHERE usuario_id=:id"),
            {"id": user_id},
        )
        assert step_up_at is not None
    finally:
        await cleanup_user(db_session, user_id)


async def test_admin_step_up_is_single_use_and_locks_after_five_failures(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="ADMIN")
    secret = await seed_enabled_mfa(db_session, user_id)
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        mfa_encryption_key=MFA_KEY,
    )
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            login_code = current_totp(secret)
            login = await client.post(
                "/api/v1/auth/login",
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                    "mfa_code": login_code,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            csrf = login.cookies.get("safe_csrf", csrf)
            consumed_step = await db_session.scalar(
                text("SELECT mfa_last_used_step FROM public.usuario WHERE usuario_id=:id"),
                {"id": user_id},
            )
            await wait_for_next_totp_step(consumed_step)

            valid_code = current_totp(secret)
            stepped_up = await client.post(
                "/api/v1/admin/step-up",
                json={"code": valid_code},
                headers={"X-CSRF-Token": csrf},
            )
            replayed = await client.post(
                "/api/v1/admin/step-up",
                json={"code": valid_code},
                headers={"X-CSRF-Token": csrf},
            )
            bad_code = invalid_totp(secret)
            failures = await asyncio.gather(
                *(
                    client.post(
                        "/api/v1/admin/step-up",
                        json={"code": bad_code},
                        headers={"X-CSRF-Token": csrf},
                    )
                    for _ in range(4)
                )
            )
            locked_attempt = await client.post(
                "/api/v1/admin/step-up",
                json={"code": bad_code},
                headers={"X-CSRF-Token": csrf},
            )

        assert stepped_up.status_code == 200
        assert stepped_up.json()["permissions"] == ["ADMIN_ACCESS"]
        assert stepped_up.json()["step_up_valid_until"] is not None
        assert replayed.status_code == 403
        assert replayed.json()["error"]["code"] == "ADMIN_STEP_UP_INVALID"
        assert replayed.json()["error"]["message"] == "El código de autenticación no es válido."
        assert sorted(response.status_code for response in failures) == [403, 403, 403, 429]
        locked_response = next(response for response in failures if response.status_code == 429)
        assert locked_response.json()["error"]["code"] == "ADMIN_STEP_UP_LOCKED"
        assert locked_attempt.status_code == 429
        row = (
            await db_session.execute(
                text(
                    "SELECT admin_step_up_attempts,admin_step_up_locked_until "
                    "FROM public.sesion_usuario WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
        ).one()
        assert row[0] == 5
        assert row[1] is not None
        assert bad_code not in locked_attempt.text
    finally:
        await cleanup_user(db_session, user_id)


async def test_admin_cannot_disable_mfa_through_general_account_endpoint(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="ADMIN")
    secret = await seed_enabled_mfa(db_session, user_id)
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
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                    "mfa_code": current_totp(secret),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            csrf = login.cookies.get("safe_csrf", csrf)
            rejected = await client.request(
                "DELETE",
                "/api/v1/account/mfa",
                json={"code": invalid_totp(secret), "password": VALID_CREDENTIAL},
                headers={"X-CSRF-Token": csrf},
            )

        assert rejected.status_code == 403
        assert rejected.json()["error"]["code"] == "ADMIN_MFA_ENFORCED"
        assert (
            await db_session.scalar(
                text("SELECT mfa_habilitado FROM public.usuario WHERE usuario_id=:id"),
                {"id": user_id},
            )
            is True
        )
    finally:
        await cleanup_user(db_session, user_id)
