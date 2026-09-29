"""Plan catalog and server-side entitlements integration tests."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_management import _cleanup_company_and_user
from tests.integration.api.test_company_registration import _login, _registration_payload


async def _subscribe(session: AsyncSession, user_id: UUID, code: str) -> None:
    await session.execute(
        text(
            "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
            "SELECT :user_id,plan_id,'ACTIVA',CURRENT_DATE,NULL FROM public.plan WHERE codigo=:code"
        ),
        {"user_id": user_id, "code": code},
    )
    await session.commit()


async def _cleanup_plan_user(session: AsyncSession, user_id: UUID) -> None:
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
    await session.commit()
    await cleanup_user(session, user_id)


async def test_plan_catalog_and_initial_trial_entitlements(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            unauthenticated = await client.get("/api/v1/me/entitlements")
            csrf = await _login(client, email)
            plans = await client.get("/api/v1/public/plans")
            entitlements = await client.get("/api/v1/me/entitlements")
        assert unauthenticated.status_code == 401
        assert plans.status_code == 200
        assert [(p["codigo"], p["precio_mensual"]) for p in plans.json()] == [
            ("ESENCIAL", "29.00"),
            ("CRECIMIENTO", "59.00"),
            ("CORPORATIVO", "119.00"),
        ]
        assert entitlements.status_code == 200
        assert entitlements.json()["has_entitlements"] is True
        assert entitlements.json()["subscription_state"] == "PRUEBA"
        assert entitlements.json()["plan"]["codigo"] == "ESENCIAL"
        assert entitlements.json()["limits"]["EMPRESAS"] == 1
        assert csrf
    finally:
        await _cleanup_plan_user(db_session, user_id)


async def test_active_plan_resolves_modules_limits_and_server_enforces_company_limit(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_user(db_session)
    await _subscribe(db_session, user_id, "ESENCIAL")
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            entitlements = await client.get("/api/v1/me/entitlements")
            first = await client.post(
                "/api/v1/companies",
                json=await _registration_payload(db_session),
                headers={"X-CSRF-Token": csrf},
            )
            company_id = first.json().get("empresa_id") or first.json().get("id")
            second = await client.post(
                "/api/v1/companies",
                json=await _registration_payload(db_session),
                headers={"X-CSRF-Token": csrf},
            )
        assert entitlements.status_code == 200
        assert entitlements.json()["has_entitlements"] is True
        assert entitlements.json()["plan"]["codigo"] == "ESENCIAL"
        assert entitlements.json()["limits"]["EMPRESAS"] == 1
        assert "SIMULADOR" not in entitlements.json()["modules"]
        assert first.status_code == 201, first.text
        assert second.status_code == 409
        assert second.json()["error"]["code"] == "PLAN_LIMIT_REACHED"
    finally:
        await _cleanup_company_and_user(db_session, user_id, company_id)


async def test_inactive_plan_is_hidden_and_grants_no_entitlements(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_user(db_session)
    await _subscribe(db_session, user_id, "ESENCIAL")
    await db_session.execute(text("UPDATE public.plan SET activo=false WHERE codigo='ESENCIAL'"))
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            plans = await client.get("/api/v1/public/plans")
            entitlements = await client.get("/api/v1/me/entitlements")
            denied = await client.post(
                "/api/v1/companies",
                json=await _registration_payload(db_session),
                headers={"X-CSRF-Token": csrf},
            )
        assert "ESENCIAL" not in {plan["codigo"] for plan in plans.json()}
        assert entitlements.json()["has_entitlements"] is False
        assert denied.status_code == 409
        assert denied.json()["error"]["code"] == "PLAN_NOT_AVAILABLE"
    finally:
        await db_session.execute(text("UPDATE public.plan SET activo=true WHERE codigo='ESENCIAL'"))
        await db_session.commit()
        await _cleanup_plan_user(db_session, user_id)


async def test_cancelled_plan_expires_at_period_end(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_user(db_session)
    await _subscribe(db_session, user_id, "ESENCIAL")
    await db_session.execute(
        text(
            "UPDATE public.suscripcion SET estado='CANCELADA',fecha_fin=CURRENT_DATE+2 "
            "WHERE usuario_id=:id"
        ),
        {"id": user_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            through_period = await client.get("/api/v1/me/entitlements")
        assert through_period.json()["has_entitlements"] is True

        await db_session.execute(
            text("UPDATE public.suscripcion SET fecha_fin=NULL WHERE usuario_id=:id"),
            {"id": user_id},
        )
        await db_session.commit()
        async with api_client(settings) as client:
            await _login(client, email)
            without_period_end = await client.get("/api/v1/me/entitlements")
        assert without_period_end.json()["has_entitlements"] is False
    finally:
        await _cleanup_plan_user(db_session, user_id)
