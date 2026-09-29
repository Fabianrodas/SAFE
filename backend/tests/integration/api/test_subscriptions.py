"""Subscription lifecycle, trial, renewal and plan-change integration tests."""

from datetime import timedelta
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import _login


async def _cleanup(session: AsyncSession, user_id: UUID) -> None:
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


async def test_first_login_starts_one_essencial_trial_with_dates(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            current = await client.get("/api/v1/me/subscription")
            await client.post(
                "/api/v1/auth/logout", headers={"X-CSRF-Token": client.cookies["safe_csrf"]}
            )
            await _login(client, email)
        assert current.status_code == 200, current.text
        body = current.json()
        assert body["plan"]["codigo"] == "ESENCIAL"
        assert body["estado"] == "PRUEBA"
        assert body["renovacion_automatica"] is True
        assert body["fecha_fin"] is not None
        assert body["proxima_renovacion"] is not None
        start_date, end_date, renewal_date = (
            await db_session.execute(
                text(
                    "SELECT fecha_inicio,fecha_fin,proxima_renovacion "
                    "FROM public.suscripcion WHERE usuario_id=:id"
                ),
                {"id": user_id},
            )
        ).one()
        assert end_date == start_date + timedelta(days=6)
        assert renewal_date == start_date + timedelta(days=7)
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.suscripcion WHERE usuario_id=:id"),
                {"id": user_id},
            )
            == 1
        )
    finally:
        await _cleanup(db_session, user_id)


async def test_renewal_toggle_and_cancellation_enforce_valid_transitions(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            scheduled = await client.post(
                "/api/v1/me/subscription/change-plan",
                json={"plan_code": "CRECIMIENTO"},
                headers={"X-CSRF-Token": csrf},
            )
            renewal = await client.patch(
                "/api/v1/me/subscription/renewal",
                json={"enabled": False},
                headers={"X-CSRF-Token": csrf},
            )
            cancelled = await client.post(
                "/api/v1/me/subscription/cancel",
                json={"reason": "No necesito continuar"},
                headers={"X-CSRF-Token": csrf},
            )
            repeated = await client.post(
                "/api/v1/me/subscription/cancel",
                json={"reason": "repetida"},
                headers={"X-CSRF-Token": csrf},
            )
        assert renewal.status_code == 200, renewal.text
        assert scheduled.status_code == 200, scheduled.text
        assert renewal.json()["renovacion_automatica"] is False
        assert cancelled.status_code == 200, cancelled.text
        assert cancelled.json()["estado"] == "CANCELADA"
        assert cancelled.json()["renovacion_automatica"] is False
        assert cancelled.json()["fecha_fin"] is not None
        assert cancelled.json()["proximo_plan"] is None
        assert cancelled.json()["cambio_plan_efectivo_en"] is None
        assert repeated.status_code == 409
        assert repeated.json()["error"]["code"] == "SUBSCRIPTION_TRANSITION_INVALID"
    finally:
        await _cleanup(db_session, user_id)


async def test_plan_change_is_scheduled_for_next_cycle_without_proration(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            scheduled = await client.post(
                "/api/v1/me/subscription/change-plan",
                json={"plan_code": "CRECIMIENTO"},
                headers={"X-CSRF-Token": csrf},
            )
            duplicate = await client.post(
                "/api/v1/me/subscription/change-plan",
                json={"plan_code": "CORPORATIVO"},
                headers={"X-CSRF-Token": csrf},
            )
            undone = await client.delete(
                "/api/v1/me/subscription/change-plan", headers={"X-CSRF-Token": csrf}
            )
        assert scheduled.status_code == 200, scheduled.text
        assert scheduled.json()["plan"]["codigo"] == "ESENCIAL"
        assert scheduled.json()["proximo_plan"]["codigo"] == "CRECIMIENTO"
        assert scheduled.json()["cambio_plan_efectivo_en"] == scheduled.json()["proxima_renovacion"]
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["code"] == "PLAN_CHANGE_ALREADY_SCHEDULED"
        assert undone.status_code == 200, undone.text
        assert undone.json()["proximo_plan"] is None
        assert undone.json()["cambio_plan_efectivo_en"] is None
    finally:
        await _cleanup(db_session, user_id)


async def test_expired_trial_transitions_to_vencida_and_loses_entitlements(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            scheduled = await client.post(
                "/api/v1/me/subscription/change-plan",
                json={"plan_code": "CRECIMIENTO"},
                headers={"X-CSRF-Token": csrf},
            )
        assert scheduled.status_code == 200, scheduled.text
        await db_session.execute(
            text(
                "UPDATE public.suscripcion SET fecha_inicio=CURRENT_DATE-7,"
                "fecha_fin=CURRENT_DATE-1 WHERE usuario_id=:id"
            ),
            {"id": user_id},
        )
        await db_session.commit()
        async with api_client(settings) as client:
            await _login(client, email)
            current = await client.get("/api/v1/me/subscription")
            access = await client.get("/api/v1/me/entitlements")
        assert current.status_code == 200
        assert current.json()["estado"] == "VENCIDA"
        assert current.json()["proximo_plan"] is None
        assert current.json()["cambio_plan_efectivo_en"] is None
        assert access.json()["has_entitlements"] is False
        assert csrf
    finally:
        await _cleanup(db_session, user_id)


async def test_subscription_access_requires_empresa_role_and_csrf_for_mutations(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    other_id, other_email = await create_user(db_session, role_code="COLABORADOR")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            unauthenticated = await client.get("/api/v1/me/subscription")
            csrf = await _login(client, email)
            missing_csrf = await client.patch(
                "/api/v1/me/subscription/renewal", json={"enabled": False}
            )
            extra_field = await client.post(
                "/api/v1/me/subscription/change-plan",
                json={"plan_code": "CORPORATIVO", "precio": "0.01"},
                headers={"X-CSRF-Token": csrf},
            )
            await _login(client, other_email)
            wrong_role = await client.get("/api/v1/me/subscription")
        assert unauthenticated.status_code == 401
        assert missing_csrf.status_code == 403
        assert extra_field.status_code == 422
        assert wrong_role.status_code == 403
    finally:
        await _cleanup(db_session, user_id)
        await _cleanup(db_session, other_id)
