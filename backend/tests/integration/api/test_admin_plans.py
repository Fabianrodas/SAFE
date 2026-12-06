"""Admin plan catalog authorization and lifecycle integration tests."""

from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.admin.plans import list_admin_plans
from tests.conftest import api_client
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
from tests.integration.api.test_payment_methods import _add_card
from tests.integration.api.test_subscription_checkout import _due_subscription, _start_checkout

_ADMIN_PLANS = "/api/v1/admin/plans"
_PLAN_PAYLOAD = {
    "codigo": "ANALITICA",
    "nombre": "Plan Analitica",
    "descripcion": "Analisis para empresas en crecimiento.",
    "precio_mensual": "39.00",
    "moneda": "USD",
    "dias_prueba": 7,
    "nivel_soporte": "GENERAL",
    "renovacion_automatica_default": True,
    "orden_visualizacion": 4,
    "activo": True,
    "disponible_venta": True,
    "modules": ["EMPRESAS", "FINANZAS"],
    "limits": {
        "EMPRESAS": 2,
        "SIMULACIONES_MENSUALES": 8,
        "CONTACTOS_MENSUALES": 3,
        "INFORMES_MENSUALES": 4,
    },
}


@pytest.mark.asyncio
async def test_plan_usage_separates_current_trials_scheduled_and_history(
    migrated_database: str, db_session: AsyncSession
) -> None:
    del migrated_database
    current_id = await db_session.scalar(
        text("SELECT plan_id FROM public.plan WHERE codigo='ESENCIAL'")
    )
    scheduled_id = await db_session.scalar(
        text("SELECT plan_id FROM public.plan WHERE codigo='CORPORATIVO'")
    )
    accounts: list[UUID] = []
    try:
        current_user, _ = await create_user(db_session, role_code="EMPRESA")
        trial_user, _ = await create_user(db_session, role_code="EMPRESA")
        historical_user, _ = await create_user(db_session, role_code="EMPRESA")
        accounts.extend((current_user, trial_user, historical_user))
        await db_session.execute(
            text(
                "INSERT INTO public.suscripcion "
                "(usuario_id,plan_id,estado,fecha_inicio,proximo_plan_id,"
                "cambio_plan_efectivo_en,proxima_renovacion) "
                "VALUES (:user,:plan,'ACTIVA',CURRENT_DATE,:next,CURRENT_DATE+30,CURRENT_DATE+30)"
            ),
            {"user": current_user, "plan": current_id, "next": scheduled_id},
        )
        await db_session.execute(
            text(
                "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio) "
                "VALUES (:user,:plan,'PRUEBA',CURRENT_DATE)"
            ),
            {"user": trial_user, "plan": current_id},
        )
        await db_session.execute(
            text(
                "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
                "VALUES (:user,:plan,'CANCELADA',CURRENT_DATE-90,CURRENT_DATE-60)"
            ),
            {"user": historical_user, "plan": current_id},
        )
        await db_session.commit()

        catalog = await list_admin_plans(db_session)
        current = next(item for item in catalog["items"] if item["codigo"] == "ESENCIAL")
        scheduled = next(item for item in catalog["items"] if item["codigo"] == "CORPORATIVO")
        assert catalog["accounts_with_plan"] == 3
        assert current["users"] == 3
        assert current["current_users"] == 1
        assert current["current_subscriptions"] == 1
        assert current["trial_users"] == 1
        assert current["trial_subscriptions"] == 1
        assert current["historical_users"] == 1
        assert scheduled["scheduled_users"] == 1
        assert scheduled["scheduled_subscriptions"] == 1
    finally:
        await db_session.rollback()
        for user_id in accounts:
            await cleanup_user(db_session, user_id)


async def _admin_context(
    migrated_database: str, db_session: AsyncSession
) -> tuple[UUID, str, str, Settings]:
    user_id, email = await create_user(db_session, role_code="ADMIN")
    secret = await seed_enabled_mfa(db_session, user_id)
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        cookie_secure_override=False,
        mfa_encryption_key=MFA_KEY,
    )
    return user_id, email, secret, settings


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


def _plan_write(plan: dict[str, object], **overrides: object) -> dict[str, object]:
    return {key: plan[key] for key in _PLAN_PAYLOAD} | overrides


@pytest.mark.asyncio
async def test_admin_plan_catalog_requires_admin_access(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as anonymous:
            anonymous_response = await anonymous.get(_ADMIN_PLANS)

        async with api_client(settings) as company:
            csrf = await csrf_token(company)
            login = await company.post(
                "/api/v1/auth/login",
                json={
                    "correo": email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied = await company.get(_ADMIN_PLANS)

        assert anonymous_response.status_code == 401
        assert anonymous_response.json()["error"]["code"] == "UNAUTHENTICATED"
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_REQUIRED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_admin_plan_catalog_and_roles_are_read_from_the_database(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    role_id = await db_session.scalar(text("SELECT rol_id FROM public.rol WHERE codigo='EMPRESA'"))
    permission_id = await db_session.scalar(
        text(
            "INSERT INTO public.permiso (codigo,nombre) "
            "VALUES ('ROADMAP_PLAN_READ_TEST','Roadmap plan read test') "
            "RETURNING permiso_id"
        )
    )
    await db_session.execute(
        text("INSERT INTO public.rol_permiso (rol_id,permiso_id) VALUES (:role,:permission)"),
        {"role": role_id, "permission": permission_id},
    )
    await db_session.commit()
    try:
        async with api_client(settings) as admin:
            await _login_admin(admin, email, secret)
            catalog = await admin.get(_ADMIN_PLANS)
            assert catalog.status_code == 200, catalog.text
            permissions = await admin.get("/api/v1/admin/roles/permissions")

        assert catalog.status_code == 200, catalog.text
        body = catalog.json()
        essential = next(item for item in body["items"] if item["codigo"] == "ESENCIAL")
        assert essential["disponible_venta"] is True
        assert essential["disponible_comercialmente"] is True
        assert essential["current_users"] == 0
        assert essential["trial_subscriptions"] == 0
        assert essential["scheduled_subscriptions"] == 0
        assert essential["historical_users"] == 0
        assert body["accounts_with_plan"] == 0
        assert set(essential["limits"]) == {
            "EMPRESAS",
            "SIMULACIONES_MENSUALES",
            "CONTACTOS_MENSUALES",
            "INFORMES_MENSUALES",
        }
        assert len(body["modules"]) == 8
        assert permissions.status_code == 200, permissions.text
        company_role = next(
            item for item in permissions.json()["roles"] if item["codigo"] == "EMPRESA"
        )
        assert "ROADMAP_PLAN_READ_TEST" in company_role["permissions"]
    finally:
        await db_session.execute(
            text("DELETE FROM public.rol_permiso WHERE permiso_id=:id"), {"id": permission_id}
        )
        await db_session.execute(
            text("DELETE FROM public.permiso WHERE permiso_id=:id"), {"id": permission_id}
        )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_plan_mutations_require_step_up_and_csrf(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            step_up_denied = await admin.post(
                _ADMIN_PLANS, json=_PLAN_PAYLOAD, headers={"X-CSRF-Token": csrf}
            )

            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            csrf_denied = await admin.post(_ADMIN_PLANS, json=_PLAN_PAYLOAD)

        assert step_up_denied.status_code == 403
        assert step_up_denied.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"
        assert csrf_denied.status_code == 403
        assert csrf_denied.json()["error"]["code"] == "CSRF_TOKEN_MISSING"
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.plan WHERE codigo='ANALITICA'")
            )
            == 0
        )
    finally:
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_can_create_update_audit_and_delete_valid_plan(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    plan_id: UUID | None = None
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            invalid_limit = {
                **_PLAN_PAYLOAD,
                "limits": {**_PLAN_PAYLOAD["limits"], "CONTACTOS_MARKETPLACE": 2},
            }
            invalid_module = {
                **_PLAN_PAYLOAD,
                "codigo": "MODULO_MALO",
                "modules": ["NO_EXISTE"],
            }
            bad_limit = await admin.post(
                _ADMIN_PLANS, json=invalid_limit, headers={"X-CSRF-Token": csrf}
            )
            bad_module = await admin.post(
                _ADMIN_PLANS, json=invalid_module, headers={"X-CSRF-Token": csrf}
            )
            created = await admin.post(
                _ADMIN_PLANS, json=_PLAN_PAYLOAD, headers={"X-CSRF-Token": csrf}
            )
            assert created.status_code == 201, created.text
            plan_id = UUID(created.json()["id"])
            duplicate = await admin.post(
                _ADMIN_PLANS, json=_PLAN_PAYLOAD, headers={"X-CSRF-Token": csrf}
            )
            edited = await admin.put(
                f"{_ADMIN_PLANS}/{plan_id}",
                json={
                    **_PLAN_PAYLOAD,
                    "nombre": "Plan Analitica Plus",
                    "limits": {**_PLAN_PAYLOAD["limits"], "EMPRESAS": 4},
                },
                headers={"X-CSRF-Token": csrf},
            )
            historic_subscription_id = await db_session.scalar(
                text(
                    "INSERT INTO public.suscripcion "
                    "(usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
                    "VALUES (:user,:plan,'VENCIDA',CURRENT_DATE-30,CURRENT_DATE-1) "
                    "RETURNING suscripcion_id"
                ),
                {"user": admin_id, "plan": plan_id},
            )
            await db_session.commit()
            protected_history_delete = await admin.delete(
                f"{_ADMIN_PLANS}/{plan_id}", headers={"X-CSRF-Token": csrf}
            )
            await db_session.execute(
                text("DELETE FROM public.suscripcion WHERE suscripcion_id=:id"),
                {"id": historic_subscription_id},
            )
            await db_session.commit()
            deleted = await admin.delete(
                f"{_ADMIN_PLANS}/{plan_id}", headers={"X-CSRF-Token": csrf}
            )
            esencial = next(
                item
                for item in (await admin.get(_ADMIN_PLANS)).json()["items"]
                if item["codigo"] == "ESENCIAL"
            )
            esencial_id = esencial["id"]
            rename_esencial = await admin.put(
                f"{_ADMIN_PLANS}/{esencial_id}",
                json=_plan_write(esencial, codigo="BASICO"),
                headers={"X-CSRF-Token": csrf},
            )
            protected_delete = await admin.delete(
                f"{_ADMIN_PLANS}/{esencial_id}", headers={"X-CSRF-Token": csrf}
            )

        assert bad_limit.status_code == 422
        assert bad_limit.json()["error"]["code"] == "ADMIN_PLAN_LIMIT_INVALID"
        assert bad_module.status_code == 422
        assert bad_module.json()["error"]["code"] == "ADMIN_PLAN_MODULE_INVALID"
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["code"] == "ADMIN_PLAN_CODE_EXISTS"
        assert edited.status_code == 200, edited.text
        assert edited.json()["nombre"] == "Plan Analitica Plus"
        assert protected_history_delete.status_code == 409
        assert protected_history_delete.json()["error"]["code"] == "ADMIN_PLAN_DELETE_PROTECTED"
        assert deleted.status_code == 204
        assert rename_esencial.status_code == 409
        assert rename_esencial.json()["error"]["code"] == "ADMIN_PLAN_CODE_PROTECTED"
        assert protected_delete.status_code == 409
        assert protected_delete.json()["error"]["code"] == "ADMIN_PLAN_DELETE_PROTECTED"
        audit_rows = (
            (
                await db_session.execute(
                    text(
                        "SELECT accion,valores_anteriores,valores_nuevos "
                        "FROM public.auditoria_cambio "
                        "WHERE tabla_afectada='plan' AND registro_id=:id ORDER BY created_at"
                    ),
                    {"id": plan_id},
                )
            )
            .mappings()
            .all()
        )
        assert [row["accion"] for row in audit_rows] == ["INSERT", "UPDATE", "DELETE"]
        assert audit_rows[0]["valores_nuevos"]["limits"]["EMPRESAS"] == 2
        assert audit_rows[1]["valores_anteriores"]["nombre"] == "Plan Analitica"
        assert audit_rows[1]["valores_nuevos"]["limits"]["EMPRESAS"] == 4
    finally:
        if plan_id is not None:
            await db_session.execute(
                text("DELETE FROM public.suscripcion WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.execute(
                text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
                {"id": plan_id},
            )
            await db_session.execute(
                text("DELETE FROM public.plan_modulo WHERE plan_id=:id"), {"id": plan_id}
            )
            await db_session.execute(
                text("DELETE FROM public.plan_limite WHERE plan_id=:id"), {"id": plan_id}
            )
            await db_session.execute(
                text("DELETE FROM public.plan WHERE plan_id=:id"), {"id": plan_id}
            )
            await db_session.commit()
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_hidden_sale_blocks_new_trials_and_changes_but_keeps_existing_renewal(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    await db_session.execute(
        text(
            "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
            "SELECT :user,plan_id,'ACTIVA',CURRENT_DATE,NULL "
            "FROM public.plan WHERE codigo='ESENCIAL'"
        ),
        {"user": user_id},
    )
    await db_session.commit()
    admin_id, admin_email, secret, admin_settings = await _admin_context(
        migrated_database, db_session
    )
    company_settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    try:
        async with api_client(admin_settings) as admin, api_client(company_settings) as company:
            admin_csrf = await _login_admin(admin, admin_email, secret)
            company_csrf = await csrf_token(company)
            company_login = await company.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": company_csrf},
            )
            assert company_login.status_code == 200
            company_csrf = company_login.cookies.get("safe_csrf", company_csrf)

            catalog = await admin.get(_ADMIN_PLANS)
            assert catalog.status_code == 200, catalog.text
            rows = catalog.json()["items"]
            essential = next(item for item in rows if item["codigo"] == "ESENCIAL")
            growth = next(item for item in rows if item["codigo"] == "CRECIMIENTO")
            price_change = await admin.put(
                f"{_ADMIN_PLANS}/{essential['id']}",
                json=_plan_write(essential, precio_mensual="30.00"),
                headers={"X-CSRF-Token": admin_csrf},
            )
            hidden_essential = await admin.put(
                f"{_ADMIN_PLANS}/{essential['id']}",
                json=_plan_write(essential, disponible_venta=False),
                headers={"X-CSRF-Token": admin_csrf},
            )
            hidden_growth = await admin.put(
                f"{_ADMIN_PLANS}/{growth['id']}",
                json=_plan_write(growth, disponible_venta=False),
                headers={"X-CSRF-Token": admin_csrf},
            )
            public_catalog = await company.get("/api/v1/public/plans")
            entitlements = await company.get("/api/v1/me/entitlements")
            scheduled_change = await company.post(
                "/api/v1/me/subscription/change-plan",
                json={"plan_code": "CRECIMIENTO"},
                headers={"X-CSRF-Token": company_csrf},
            )
            await _add_card(company, company_csrf, pan="4242424242424242", cvc="123")
            await _due_subscription(db_session, user_id)
            renewal = await _start_checkout(company, company_csrf, plan_code="ESENCIAL")

        assert catalog.status_code == 200
        assert price_change.status_code == 409
        assert price_change.json()["error"]["code"] == "ADMIN_PLAN_TERMS_LOCKED"
        assert hidden_essential.status_code == 200, hidden_essential.text
        assert hidden_growth.status_code == 200, hidden_growth.text
        assert entitlements.status_code == 200 and entitlements.json()["has_entitlements"] is True
        assert "ESENCIAL" not in {item["codigo"] for item in public_catalog.json()}
        assert scheduled_change.status_code == 409
        assert scheduled_change.json()["error"]["code"] == "PLAN_NOT_AVAILABLE"
        assert renewal.status_code == 201, renewal.text
        assert renewal.json()["monto"] == "29.00"
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.pago WHERE suscripcion_id IN "
                "(SELECT suscripcion_id FROM public.suscripcion WHERE usuario_id=:id)"
            ),
            {"id": user_id},
        )
        await db_session.execute(
            text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
        )
        await db_session.execute(
            text("DELETE FROM public.metodo_pago WHERE usuario_id=:id"), {"id": user_id}
        )
        await db_session.execute(
            text(
                "UPDATE public.plan SET disponible_venta=true "
                "WHERE codigo IN ('ESENCIAL','CRECIMIENTO')"
            )
        )
        await db_session.commit()
        await cleanup_user(db_session, user_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_hidden_esencial_does_not_create_an_initial_trial(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    await db_session.execute(
        text("UPDATE public.plan SET disponible_venta=false WHERE codigo='ESENCIAL'")
    )
    await db_session.commit()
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
            entitlements = await client.get("/api/v1/me/entitlements")

        assert entitlements.status_code == 200
        assert entitlements.json()["has_entitlements"] is False
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.suscripcion WHERE usuario_id=:id"),
                {"id": user_id},
            )
            == 0
        )
    finally:
        await db_session.execute(
            text("UPDATE public.plan SET disponible_venta=true WHERE codigo='ESENCIAL'")
        )
        await db_session.commit()
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_pending_subscription_payment_locks_plan_terms_until_closed(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, _ = await create_user(db_session, role_code="EMPRESA")
    subscription_id = await db_session.scalar(
        text(
            "INSERT INTO public.suscripcion "
            "(usuario_id,plan_id,estado,fecha_inicio,fecha_fin,proxima_renovacion) "
            "SELECT :user,plan_id,'VENCIDA',CURRENT_DATE-30,CURRENT_DATE-1,CURRENT_DATE-1 "
            "FROM public.plan WHERE codigo='ESENCIAL' RETURNING suscripcion_id"
        ),
        {"user": user_id},
    )
    await db_session.execute(
        text(
            "INSERT INTO public.pago "
            "(suscripcion_id,plan_id,tipo_pago,monto,moneda,proveedor,"
            "referencia_transaccion,estado) "
            "SELECT :subscription,plan_id,'SUSCRIPCION',29,'USD','SAFE_MOCK',"
            ":reference,'PENDIENTE' "
            "FROM public.plan WHERE codigo='ESENCIAL'"
        ),
        {"subscription": subscription_id, "reference": f"roadmap_{user_id.hex}"},
    )
    await db_session.commit()
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            catalog = await admin.get(_ADMIN_PLANS)
            assert catalog.status_code == 200, catalog.text
            essential = next(
                item for item in catalog.json()["items"] if item["codigo"] == "ESENCIAL"
            )
            locked = await admin.put(
                f"{_ADMIN_PLANS}/{essential['id']}",
                json=_plan_write(essential, precio_mensual="30.00"),
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text("UPDATE public.pago SET estado='RECHAZADO' WHERE suscripcion_id=:id"),
                {"id": subscription_id},
            )
            await db_session.commit()
            closed_payment = await admin.put(
                f"{_ADMIN_PLANS}/{essential['id']}",
                json=_plan_write(essential, precio_mensual="30.00"),
                headers={"X-CSRF-Token": csrf},
            )

        assert locked.status_code == 409
        assert locked.json()["error"]["code"] == "ADMIN_PLAN_TERMS_LOCKED"
        assert closed_payment.status_code == 200, closed_payment.text
        assert closed_payment.json()["precio_mensual"] == "30.00"
    finally:
        await db_session.execute(
            text("DELETE FROM public.pago WHERE suscripcion_id=:id"), {"id": subscription_id}
        )
        await db_session.execute(
            text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
        )
        await db_session.execute(
            text("UPDATE public.plan SET precio_mensual=29 WHERE codigo='ESENCIAL'")
        )
        await db_session.commit()
        await cleanup_user(db_session, user_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_scheduled_subscriber_locks_target_terms_and_can_renew_after_sale_hides(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    await db_session.execute(
        text(
            "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
            "SELECT :user,plan_id,'ACTIVA',CURRENT_DATE,NULL "
            "FROM public.plan WHERE codigo='ESENCIAL'"
        ),
        {"user": user_id},
    )
    await db_session.commit()
    admin_id, admin_email, secret, admin_settings = await _admin_context(
        migrated_database, db_session
    )
    company_settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    custom_plan_id: UUID | None = None
    try:
        async with api_client(admin_settings) as admin, api_client(company_settings) as company:
            admin_csrf = await _login_admin(admin, admin_email, secret)
            created_plan = await admin.post(
                _ADMIN_PLANS,
                json=_PLAN_PAYLOAD,
                headers={"X-CSRF-Token": admin_csrf},
            )
            assert created_plan.status_code == 201, created_plan.text
            custom_plan_id = UUID(created_plan.json()["id"])
            company_csrf = await csrf_token(company)
            login = await company.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": company_csrf},
            )
            assert login.status_code == 200
            company_csrf = login.cookies.get("safe_csrf", company_csrf)
            scheduled = await company.post(
                "/api/v1/me/subscription/change-plan",
                json={"plan_code": "ANALITICA"},
                headers={"X-CSRF-Token": company_csrf},
            )
            catalog = await admin.get(_ADMIN_PLANS)
            assert catalog.status_code == 200, catalog.text
            growth = next(item for item in catalog.json()["items"] if item["codigo"] == "ANALITICA")
            locked = await admin.put(
                f"{_ADMIN_PLANS}/{growth['id']}",
                json=_plan_write(growth, precio_mensual="40.00"),
                headers={"X-CSRF-Token": admin_csrf},
            )
            hidden = await admin.put(
                f"{_ADMIN_PLANS}/{growth['id']}",
                json=_plan_write(growth, disponible_venta=False),
                headers={"X-CSRF-Token": admin_csrf},
            )
            subscription = await company.get("/api/v1/me/subscription")
            public_catalog = await company.get("/api/v1/public/plans")
            await _add_card(company, company_csrf, pan="4242424242424242", cvc="123")
            await _due_subscription(db_session, user_id)
            renewal = await _start_checkout(company, company_csrf, plan_code="ANALITICA")

        assert scheduled.status_code == 200, scheduled.text
        assert locked.status_code == 409
        assert locked.json()["error"]["code"] == "ADMIN_PLAN_TERMS_LOCKED"
        assert hidden.status_code == 200, hidden.text
        assert subscription.status_code == 200
        assert subscription.json()["proximo_plan"]["codigo"] == "ANALITICA"
        assert "ANALITICA" not in {item["codigo"] for item in public_catalog.json()}
        assert renewal.status_code == 201, renewal.text
        assert renewal.json()["monto"] == "39.00"
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.pago WHERE suscripcion_id IN "
                "(SELECT suscripcion_id FROM public.suscripcion WHERE usuario_id=:id)"
            ),
            {"id": user_id},
        )
        await db_session.execute(
            text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
        )
        await db_session.execute(
            text("DELETE FROM public.metodo_pago WHERE usuario_id=:id"), {"id": user_id}
        )
        if custom_plan_id is not None:
            await db_session.execute(
                text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
                {"id": custom_plan_id},
            )
            await db_session.execute(
                text("DELETE FROM public.plan_modulo WHERE plan_id=:id"),
                {"id": custom_plan_id},
            )
            await db_session.execute(
                text("DELETE FROM public.plan_limite WHERE plan_id=:id"),
                {"id": custom_plan_id},
            )
            await db_session.execute(
                text("DELETE FROM public.plan WHERE plan_id=:id"), {"id": custom_plan_id}
            )
        await db_session.commit()
        await cleanup_user(db_session, user_id)
        await cleanup_user(db_session, admin_id)
