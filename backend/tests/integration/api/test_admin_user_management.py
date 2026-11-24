"""Contratos API para la gestion segura de cuentas desde Admin."""

from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

import app.modules.admin.management as admin_management
from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_admin_authorization import (
    MFA_KEY,
    current_totp,
    seed_enabled_mfa,
)
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)
from tests.integration.api.test_company_registration import (
    _cleanup_registration,
    _login,
    _registration_payload,
)
from tests.integration.api.test_financial_drafts import _register_company
from tests.integration.api.test_marketplace_search import (
    _cleanup_marketplace,
    _create_professional,
)

_MANAGEMENT_USERS = "/api/v1/admin/management/users"
_MANAGEMENT_COMPANIES = "/api/v1/admin/management/companies"
_MANAGEMENT_COLLABORATORS = "/api/v1/admin/management/collaborators"


async def _admin_session(
    migrated_database: str, db_session: AsyncSession
) -> tuple[UUID, Settings, str]:
    admin_id, email = await create_user(db_session, role_code="ADMIN")
    secret = await seed_enabled_mfa(db_session, admin_id)
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        cookie_secure_override=False,
        mfa_encryption_key=MFA_KEY,
    )
    return admin_id, settings, f"{email}|{secret}"


async def _login_admin(client, email: str, secret: str) -> str:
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
    assert login.status_code == 200, login.text
    return login.cookies.get("safe_csrf", csrf)


@pytest.mark.asyncio
async def test_admin_user_listing_requires_admin_mfa_and_returns_a_bounded_safe_page(
    migrated_database: str, db_session: AsyncSession
) -> None:
    company_id, company_email = await create_user(db_session, role_code="EMPRESA")
    matched_id, matched_email = await create_user(db_session, role_code="EMPRESA")
    await db_session.execute(
        text("UPDATE public.usuario SET nombres='Ada',apellidos='Lovelace' WHERE usuario_id=:id"),
        {"id": matched_id},
    )
    second_id, _ = await create_user(db_session, role_code="COLABORADOR")
    no_mfa_admin_id, no_mfa_admin_email = await create_user(db_session, role_code="ADMIN")
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    try:
        async with api_client(settings) as anonymous:
            response = await anonymous.get(_MANAGEMENT_USERS, params={"q": matched_email})
        assert response.status_code == 401

        async with api_client(settings) as company:
            csrf = await csrf_token(company)
            login = await company.post(
                "/api/v1/auth/login",
                json={"correo": company_email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            response = await company.get(_MANAGEMENT_USERS)
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "ADMIN_REQUIRED"

        async with api_client(settings) as no_mfa_admin:
            csrf = await csrf_token(no_mfa_admin)
            login = await no_mfa_admin.post(
                "/api/v1/auth/login",
                json={
                    "correo": no_mfa_admin_email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            response = await no_mfa_admin.get(_MANAGEMENT_USERS)
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "ADMIN_MFA_REQUIRED"

        admin_id, admin_settings, credentials = await _admin_session(migrated_database, db_session)
        admin_email, secret = credentials.split("|", maxsplit=1)
        async with api_client(admin_settings) as admin:
            csrf = await _login_admin(admin, admin_email, secret)
            response = await admin.get(
                _MANAGEMENT_USERS,
                params={"q": matched_email, "page": 1, "page_size": 1},
            )
            full_name_search = await admin.get(
                _MANAGEMENT_USERS,
                params={"q": "Ada Lovelace", "sin_empresa": "true", "page_size": 1},
            )
            no_company = await admin.get(_MANAGEMENT_USERS, params={"sin_empresa": "true"})
            oversized_page = await admin.get(_MANAGEMENT_USERS, params={"page_size": 101})
        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["total"] == 1
        assert payload["page"] == 1
        assert payload["page_size"] == 1
        assert len(payload["items"]) == 1
        assert payload["items"][0]["id"] == str(matched_id)
        assert payload["items"][0]["correo"] == matched_email
        assert payload["items"][0]["estado"] == "ACTIVO"
        assert full_name_search.status_code == 200, full_name_search.text
        assert full_name_search.json()["total"] == 1
        assert full_name_search.json()["items"][0]["id"] == str(matched_id)
        assert "password_hash" not in payload["items"][0]
        assert "mfa_secret_enc" not in payload["items"][0]
        assert "meta_financiera" not in payload["items"][0]
        assert no_company.status_code == 200
        assert no_company.json()["total"] == 2
        assert {row["role"] for row in no_company.json()["items"]} == {"EMPRESA"}
        assert oversized_page.status_code == 422
        assert csrf
    finally:
        await cleanup_user(db_session, company_id)
        await cleanup_user(db_session, matched_id)
        await cleanup_user(db_session, second_id)
        await cleanup_user(db_session, no_mfa_admin_id)
        if "admin_id" in locals():
            await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_can_suspend_and_reactivate_account_with_audit_and_session_revocation(
    migrated_database: str, db_session: AsyncSession
) -> None:
    target_id, target_email = await create_user(db_session, role_code="EMPRESA")
    target_settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    async with api_client(target_settings) as target:
        target_csrf = await csrf_token(target)
        login = await target.post(
            "/api/v1/auth/login",
            json={"correo": target_email, "password": VALID_CREDENTIAL, "recordarme": False},
            headers={"X-CSRF-Token": target_csrf},
        )
        assert login.status_code == 200

    admin_id, settings, credentials = await _admin_session(migrated_database, db_session)
    admin_email, secret = credentials.split("|", maxsplit=1)
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, admin_email, secret)
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            denied = await admin.patch(
                f"{_MANAGEMENT_USERS}/{target_id}/state",
                json={"estado": "SUSPENDIDO"},
                headers={"X-CSRF-Token": csrf},
            )
            assert denied.status_code == 403
            assert denied.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"

            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            missing_csrf = await admin.patch(
                f"{_MANAGEMENT_USERS}/{target_id}/state", json={"estado": "SUSPENDIDO"}
            )
            assert missing_csrf.status_code == 403
            assert missing_csrf.json()["error"]["code"] == "CSRF_TOKEN_MISSING"

            suspended = await admin.patch(
                f"{_MANAGEMENT_USERS}/{target_id}/state",
                json={"estado": "SUSPENDIDO"},
                headers={"X-CSRF-Token": csrf},
            )
            repeated = await admin.patch(
                f"{_MANAGEMENT_USERS}/{target_id}/state",
                json={"estado": "SUSPENDIDO"},
                headers={"X-CSRF-Token": csrf},
            )

            assert suspended.status_code == 200, suspended.text
            assert suspended.json()["estado"] == "SUSPENDIDO"
            assert repeated.status_code == 409
            assert repeated.json()["error"]["code"] == "ADMIN_USER_STATE_UNCHANGED"
            assert (
                await db_session.scalar(
                    text("SELECT estado FROM public.usuario WHERE usuario_id=:id"),
                    {"id": target_id},
                )
                == "SUSPENDIDO"
            )
            active_sessions = await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.sesion_usuario "
                    "WHERE usuario_id=:id AND revocada=false AND fecha_cierre IS NULL"
                ),
                {"id": target_id},
            )
            assert active_sessions == 0
            audit = (
                await db_session.execute(
                    text(
                        "SELECT valores_anteriores,valores_nuevos,usuario_id "
                        "FROM public.auditoria_cambio WHERE tabla_afectada='usuario' "
                        "AND registro_id=:id AND accion='UPDATE' "
                        "ORDER BY created_at DESC LIMIT 1"
                    ),
                    {"id": target_id},
                )
            ).one()
            assert audit.valores_anteriores == {"estado": "ACTIVO"}
            assert audit.valores_nuevos == {"estado": "SUSPENDIDO"}
            assert audit.usuario_id == admin_id

            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            reactivated = await admin.patch(
                f"{_MANAGEMENT_USERS}/{target_id}/state",
                json={"estado": "ACTIVO"},
                headers={"X-CSRF-Token": csrf},
            )
            assert reactivated.status_code == 200
            assert reactivated.json()["estado"] == "ACTIVO"
            assert (
                await db_session.scalar(
                    text("SELECT estado FROM public.usuario WHERE usuario_id=:id"),
                    {"id": target_id},
                )
                == "ACTIVO"
            )
    finally:
        await cleanup_user(db_session, target_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_suspension_hides_collaborator_from_marketplace_and_reactivation_restores_it(
    migrated_database: str, db_session: AsyncSession
) -> None:
    requester_id, requester_email = await create_company_user(db_session)
    requester_settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    profile: tuple[UUID, UUID, UUID, UUID] | None = None
    admin_id: UUID | None = None
    admin_settings: Settings | None = None
    credentials: str | None = None
    try:
        async with api_client(requester_settings) as requester:
            company_id, _ = await _register_company(db_session, requester, requester_email)
            profile = await _create_professional(
                db_session,
                names=("Lifecycle", "Visibility Target"),
                specialty_code="TRIBUTARIO",
                rate=35,
                profession="Abogada",
            )
            collaborator_id = profile[2]
            request_id = await db_session.scalar(
                text(
                    "INSERT INTO public.solicitud_contacto "
                    "(empresa_id,colaborador_id,descripcion,estado) "
                    "VALUES (:company,:collaborator,'Suspension warning fixture',"
                    "'CONTACTO_LIBERADO') RETURNING solicitud_contacto_id"
                ),
                {"company": UUID(company_id), "collaborator": collaborator_id},
            )
            appointment_id = await db_session.scalar(
                text(
                    "INSERT INTO public.cita "
                    "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
                    "modalidad,estado) "
                    "VALUES (:request,:collaborator,clock_timestamp()+make_interval(days=>1),"
                    "clock_timestamp()+make_interval(days=>1,mins=>60),'VIRTUAL','CONFIRMADA') "
                    "RETURNING cita_id"
                ),
                {"request": request_id, "collaborator": collaborator_id},
            )
            await db_session.commit()
            visible = await requester.get(
                "/api/v1/marketplace/professionals", params={"q": "Lifecycle Visibility"}
            )
            assert visible.status_code == 200, visible.text
            assert [item["id"] for item in visible.json()["items"]] == [str(collaborator_id)]

            admin_id, admin_settings, credentials = await _admin_session(
                migrated_database, db_session
            )
            admin_email, secret = credentials.split("|", maxsplit=1)
            async with api_client(admin_settings) as admin:
                csrf = await _login_admin(admin, admin_email, secret)
                await db_session.execute(
                    text(
                        "UPDATE public.sesion_usuario SET admin_step_up_at=now() "
                        "WHERE usuario_id=:id"
                    ),
                    {"id": admin_id},
                )
                await db_session.commit()
                managed = await admin.get(
                    _MANAGEMENT_COLLABORATORS,
                    params={"q": "Lifecycle Visibility", "estado_cuenta": "ACTIVO"},
                )
                assert managed.status_code == 200, managed.text
                assert managed.json()["items"][0]["active_appointments"] == 1
                suspended = await admin.patch(
                    f"{_MANAGEMENT_USERS}/{profile[0]}/state",
                    json={"estado": "SUSPENDIDO"},
                    headers={"X-CSRF-Token": csrf},
                )
                assert suspended.status_code == 200, suspended.text

                hidden_from_search = await requester.get(
                    "/api/v1/marketplace/professionals",
                    params={"q": "Lifecycle Visibility"},
                )
                hidden_profile = await requester.get(
                    f"/api/v1/marketplace/professionals/{collaborator_id}"
                )
                assert hidden_from_search.status_code == 200, hidden_from_search.text
                assert hidden_from_search.json()["items"] == []
                assert hidden_profile.status_code == 404
                assert (
                    await db_session.scalar(
                        text("SELECT estado FROM public.cita WHERE cita_id=:id"),
                        {"id": appointment_id},
                    )
                    == "CONFIRMADA"
                )

                reactivated = await admin.patch(
                    f"{_MANAGEMENT_USERS}/{profile[0]}/state",
                    json={"estado": "ACTIVO"},
                    headers={"X-CSRF-Token": csrf},
                )
                assert reactivated.status_code == 200, reactivated.text

            visible_again = await requester.get(
                "/api/v1/marketplace/professionals", params={"q": "Lifecycle Visibility"}
            )
            assert visible_again.status_code == 200, visible_again.text
            assert [item["id"] for item in visible_again.json()["items"]] == [str(collaborator_id)]
    finally:
        if profile is not None:
            await _cleanup_marketplace(db_session, requester_id, company_id, [profile])
        else:
            await _cleanup_registration(db_session, requester_id, company_id)
            await cleanup_user(db_session, requester_id)
        if admin_id is not None:
            await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_state_endpoint_rejects_admin_targets_and_financial_mass_assignment(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, settings, credentials = await _admin_session(migrated_database, db_session)
    admin_email, secret = credentials.split("|", maxsplit=1)
    target_id, _ = await create_user(db_session, role_code="EMPRESA")
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, admin_email, secret)
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            admin_target = await admin.patch(
                f"{_MANAGEMENT_USERS}/{admin_id}/state",
                json={"estado": "SUSPENDIDO"},
                headers={"X-CSRF-Token": csrf},
            )
            financial_payload = await admin.patch(
                f"{_MANAGEMENT_USERS}/{target_id}/state",
                json={"estado": "SUSPENDIDO", "meta_financiera": "alterada"},
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text("UPDATE public.usuario SET estado='BLOQUEADO' WHERE usuario_id=:id"),
                {"id": target_id},
            )
            await db_session.commit()
            blocked_state = await admin.patch(
                f"{_MANAGEMENT_USERS}/{target_id}/state",
                json={"estado": "ACTIVO"},
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text("UPDATE public.usuario SET estado='ACTIVO' WHERE usuario_id=:id"),
                {"id": target_id},
            )
            await db_session.commit()

        assert admin_target.status_code == 403
        assert admin_target.json()["error"]["code"] == "ADMIN_ACCOUNT_STATE_FORBIDDEN"
        assert financial_payload.status_code == 422
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.usuario WHERE usuario_id=:id"), {"id": target_id}
            )
            == "ACTIVO"
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.auditoria_cambio "
                    "WHERE registro_id=:id AND tabla_afectada='usuario' AND accion='UPDATE'"
                ),
                {"id": target_id},
            )
            == 0
        )

        assert blocked_state.status_code == 409
        assert blocked_state.json()["error"]["code"] == "ADMIN_USER_STATE_NOT_CHANGEABLE"
    finally:
        await cleanup_user(db_session, target_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_state_and_session_revocation_roll_back_when_audit_fails(
    migrated_database: str,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    target_id, target_email = await create_user(db_session, role_code="EMPRESA")
    target_settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    async with api_client(target_settings) as target:
        target_csrf = await csrf_token(target)
        login = await target.post(
            "/api/v1/auth/login",
            json={"correo": target_email, "password": VALID_CREDENTIAL, "recordarme": False},
            headers={"X-CSRF-Token": target_csrf},
        )
        assert login.status_code == 200

    admin_id, settings, credentials = await _admin_session(migrated_database, db_session)
    admin_email, secret = credentials.split("|", maxsplit=1)

    async def fail_audit(*_args, **_kwargs) -> None:
        raise RuntimeError("simulated audit failure")

    monkeypatch.setattr(admin_management, "record_change", fail_audit)
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, admin_email, secret)
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            try:
                response = await admin.patch(
                    f"{_MANAGEMENT_USERS}/{target_id}/state",
                    json={"estado": "SUSPENDIDO"},
                    headers={"X-CSRF-Token": csrf},
                )
            except RuntimeError as error:
                assert str(error) == "simulated audit failure"
            else:
                assert response.status_code == 500

        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.usuario WHERE usuario_id=:id"),
                {"id": target_id},
            )
            == "ACTIVO"
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.sesion_usuario "
                    "WHERE usuario_id=:id AND revocada=false AND fecha_cierre IS NULL"
                ),
                {"id": target_id},
            )
            == 1
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.auditoria_cambio WHERE registro_id=:id "
                    "AND tabla_afectada='usuario' AND accion='UPDATE'"
                ),
                {"id": target_id},
            )
            == 0
        )
    finally:
        await cleanup_user(db_session, target_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_company_and_collaborator_pages_are_filtered_bounded_and_safe(
    migrated_database: str, db_session: AsyncSession
) -> None:
    company_user_id, company_email = await create_company_user(db_session)
    company_settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    collaborator_user_id, collaborator_email = await create_user(
        db_session, role_code="COLABORADOR"
    )
    application_id = None
    collaborator_id = None
    admin_id, admin_settings, credentials = await _admin_session(migrated_database, db_session)
    admin_email, secret = credentials.split("|", maxsplit=1)
    try:
        async with api_client(company_settings) as company:
            company_csrf = await _login(company, company_email)
            registered = await company.post(
                "/api/v1/companies",
                json=await _registration_payload(db_session),
                headers={"X-CSRF-Token": company_csrf},
            )
        assert registered.status_code == 201, registered.text
        company_id = registered.json()["id"]
        next_plan_id = await db_session.scalar(
            text("SELECT plan_id FROM public.plan WHERE codigo='CRECIMIENTO'")
        )
        change_date = await db_session.scalar(text("SELECT CURRENT_DATE + 7"))
        assert next_plan_id is not None
        await db_session.execute(
            text(
                "UPDATE public.suscripcion SET proximo_plan_id=:plan_id,"
                "cambio_plan_efectivo_en=:effective_on WHERE usuario_id="
                "(SELECT usuario_id FROM public.empresa WHERE empresa_id=:company_id)"
            ),
            {"plan_id": next_plan_id, "effective_on": change_date, "company_id": company_id},
        )

        await db_session.execute(
            text(
                "UPDATE public.usuario SET nombres='Ada',apellidos='Lovelace' WHERE usuario_id=:id"
            ),
            {"id": collaborator_user_id},
        )
        application_id = await db_session.scalar(
            text(
                "INSERT INTO public.postulacion_profesional "
                "(nombres,apellidos,correo,telefono,area_especializacion,cv_url,"
                "descripcion_profesional,modalidad_atencion,estado,reviewed_at) "
                "VALUES ('Ada','Lovelace',:email,'0991234567','Servicios profesionales',"
                "'https://files.example/private-cv.pdf','Perfil de prueba',:modality,"
                "'APROBADA',now()) "
                "RETURNING postulacion_id"
            ),
            {"email": collaborator_email, "modality": "VIRTUAL"},
        )
        collaborator_id = await db_session.scalar(
            text(
                "INSERT INTO public.colaborador "
                "(usuario_id,postulacion_id,area_especializacion,profesion,cv_url,"
                "numero_licencia,archivo_credencial_url,descripcion_profesional,"
                "modalidad_atencion,pais_atencion,ciudad_atencion,tarifa_referencial,"
                "anios_experiencia,visible_marketplace,estado,estado_disponibilidad) "
                "VALUES (:user_id,:application_id,'Servicios profesionales','Contadora',"
                "'https://files.example/private-cv.pdf','LICENSE-PRIVATE',"
                "'https://files.example/private-license.pdf','Perfil de prueba','VIRTUAL',"
                "'Ecuador','Quito',75,8,true,'ACTIVO','DISPONIBLE') "
                "RETURNING colaborador_id"
            ),
            {"user_id": collaborator_user_id, "application_id": application_id},
        )
        specialty_id = await db_session.scalar(
            text(
                "SELECT especialidad_id FROM public.especialidad_profesional "
                "WHERE activo ORDER BY nombre LIMIT 1"
            )
        )
        assert specialty_id is not None
        await db_session.execute(
            text(
                "INSERT INTO public.colaborador_especialidad "
                "(colaborador_id,especialidad_id,es_principal,anios_experiencia,activo) "
                "VALUES (:collaborator,:specialty,true,8,true)"
            ),
            {"collaborator": collaborator_id, "specialty": specialty_id},
        )
        for days_from_now, appointment_state in (
            (1, "PROGRAMADA"),
            (2, "CONFIRMADA"),
            (3, "CANCELADA"),
            (4, "COMPLETADA"),
            (-1, "CONFIRMADA"),
        ):
            request_id = await db_session.scalar(
                text(
                    "INSERT INTO public.solicitud_contacto "
                    "(empresa_id,colaborador_id,descripcion,estado) "
                    "VALUES (:company,:collaborator,'Admin appointment warning fixture',"
                    "'CONTACTO_LIBERADO') RETURNING solicitud_contacto_id"
                ),
                {"company": company_id, "collaborator": collaborator_id},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.cita "
                    "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
                    "modalidad,estado) "
                    "VALUES (:request,:collaborator,clock_timestamp()+make_interval(days=>:days),"
                    "clock_timestamp()+make_interval(days=>:days,mins=>30),'VIRTUAL',:state)"
                ),
                {
                    "request": request_id,
                    "collaborator": collaborator_id,
                    "days": days_from_now,
                    "state": appointment_state,
                },
            )
        await db_session.commit()

        async with api_client(admin_settings) as admin:
            await _login_admin(admin, admin_email, secret)
            companies = await admin.get(
                _MANAGEMENT_COMPANIES,
                params={"q": "Acme", "estado": "ACTIVA", "page_size": 1},
            )
            collaborators = await admin.get(
                _MANAGEMENT_COLLABORATORS,
                params={
                    "q": "Ada Lovelace",
                    "estado_cuenta": "ACTIVO",
                    "estado_perfil": "ACTIVO",
                    "page_size": 1,
                },
            )
            oversized_page = await admin.get(_MANAGEMENT_COLLABORATORS, params={"page_size": 101})

        assert companies.status_code == 200, companies.text
        company_page = companies.json()
        assert company_page["total"] == 1
        assert company_page["page_size"] == 1
        assert company_page["items"][0]["id"] == str(company_id)
        assert company_page["items"][0]["nombre_comercial"] == "Acme"
        assert company_page["items"][0]["next_plan"] == "Plan Crecimiento"
        assert company_page["items"][0]["next_plan_effective_at"] == str(change_date)
        assert "meta_financiera" not in company_page["items"][0]
        assert "objetivo_principal" not in company_page["items"][0]

        assert collaborators.status_code == 200, collaborators.text
        collaborator_page = collaborators.json()
        assert collaborator_page["total"] == 1
        assert collaborator_page["items"][0]["id"] == str(collaborator_id)
        assert collaborator_page["items"][0]["specialties"]
        assert collaborator_page["items"][0]["active_appointments"] == 2
        assert "cv_url" not in collaborator_page["items"][0]
        assert "numero_licencia" not in collaborator_page["items"][0]
        assert "tarifa_referencial" not in collaborator_page["items"][0]
        assert oversized_page.status_code == 422
    finally:
        if collaborator_id is not None:
            await db_session.execute(
                text(
                    "DELETE FROM public.cita appointment "
                    "USING public.solicitud_contacto request "
                    "WHERE appointment.solicitud_contacto_id=request.solicitud_contacto_id "
                    "AND request.colaborador_id=:id"
                ),
                {"id": collaborator_id},
            )
            await db_session.execute(
                text("DELETE FROM public.solicitud_contacto WHERE colaborador_id=:id"),
                {"id": collaborator_id},
            )
            await db_session.execute(
                text("DELETE FROM public.colaborador_especialidad WHERE colaborador_id=:id"),
                {"id": collaborator_id},
            )
            await db_session.execute(
                text("DELETE FROM public.colaborador WHERE colaborador_id=:id"),
                {"id": collaborator_id},
            )
        if application_id is not None:
            await db_session.execute(
                text("DELETE FROM public.postulacion_profesional WHERE postulacion_id=:id"),
                {"id": application_id},
            )
        await db_session.commit()
        await cleanup_user(db_session, collaborator_user_id)
        await _cleanup_registration(db_session, company_user_id, company_id)
        await cleanup_user(db_session, admin_id)
