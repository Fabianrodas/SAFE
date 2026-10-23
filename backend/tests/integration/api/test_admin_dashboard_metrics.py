"""The Admin dashboard exposes bounded, aggregate-only platform metrics."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.admin.dashboard_metrics import get_admin_dashboard_metrics
from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_ENDPOINT = "/api/v1/admin/dashboard-metrics"


class _Result:
    def __init__(self, row: dict[str, object]) -> None:
        self.row = row

    def mappings(self) -> "_Result":
        return self

    def one(self) -> dict[str, object]:
        return self.row


class _SessionSpy:
    def __init__(self, row: dict[str, object]) -> None:
        self.row = row
        self.statements: list[object] = []

    async def execute(self, statement: object) -> _Result:
        self.statements.append(statement)
        return _Result(self.row)


@pytest.mark.asyncio
async def test_empty_aggregate_returns_four_zero_totals_and_twelve_zero_months() -> None:
    months = [
        {"month": f"2026-{month:02d}", "registrations": 0, "subscriptions": 0}
        for month in range(1, 13)
    ]
    session = _SessionSpy(
        {
            "active_users": 0,
            "registered_companies": 0,
            "active_subscriptions": 0,
            "validated_professionals": 0,
            "monthly": months,
        }
    )

    result = await get_admin_dashboard_metrics(session)  # type: ignore[arg-type]

    assert result["totals"] == {
        "active_users": 0,
        "registered_companies": 0,
        "active_subscriptions": 0,
        "validated_professionals": 0,
    }
    assert result["monthly"] == months
    assert len(session.statements) == 1


@pytest.mark.asyncio
async def test_admin_dashboard_metrics_requires_admin_access(
    migrated_database: str, db_session: AsyncSession
) -> None:
    company_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as anonymous:
            anonymous_response = await anonymous.get(_ENDPOINT)

        async with api_client(settings) as company:
            csrf = await csrf_token(company)
            login = await company.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied_response = await company.get(_ENDPOINT)

        assert anonymous_response.status_code == 401
        assert denied_response.status_code == 403
        assert denied_response.json()["error"]["code"] == "ADMIN_REQUIRED"
    finally:
        await cleanup_user(db_session, company_id)


@pytest.mark.asyncio
async def test_admin_dashboard_metrics_returns_twelve_empty_buckets(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, admin_email, admin_secret, settings = await _admin_context(
        migrated_database, db_session
    )
    try:
        async with api_client(settings) as admin:
            await _login_admin(admin, admin_email, admin_secret)
            response = await admin.get(_ENDPOINT)

        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["totals"] == {
            "active_users": 0,
            "registered_companies": 0,
            "active_subscriptions": 0,
            "validated_professionals": 0,
        }
        assert len(payload["monthly"]) == 12
        assert all(
            item["registrations"] == 0 and item["subscriptions"] == 0 for item in payload["monthly"]
        )
    finally:
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_dashboard_metrics_are_aggregated_and_exclude_private_fields(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, admin_email, admin_secret, settings = await _admin_context(
        migrated_database, db_session
    )
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    previous_user_id, _ = await create_user(db_session, role_code="EMPRESA")
    month_start = await db_session.scalar(
        text("SELECT date_trunc('month', timezone('America/Guayaquil', now()))::date")
    )
    await db_session.execute(
        text("UPDATE public.usuario SET created_at=:created_at WHERE usuario_id=:id"),
        {
            "created_at": datetime.combine(month_start, datetime.min.time(), tzinfo=UTC)
            + timedelta(hours=12),
            "id": user_id,
        },
    )
    previous_month_start = month_start - timedelta(days=1)
    previous_month_start = previous_month_start.replace(day=1)
    await db_session.execute(
        text("UPDATE public.usuario SET created_at=:created_at WHERE usuario_id=:id"),
        {
            "created_at": datetime.combine(previous_month_start, datetime.min.time(), tzinfo=UTC)
            + timedelta(hours=12),
            "id": previous_user_id,
        },
    )
    plan_id = await db_session.scalar(
        text("SELECT plan_id FROM public.plan WHERE codigo='CORPORATIVO'")
    )
    subscription_id = await db_session.scalar(
        text(
            "INSERT INTO public.suscripcion "
            "(usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
            "VALUES (:user_id,:plan_id,'ACTIVA',CURRENT_DATE,NULL) "
            "RETURNING suscripcion_id"
        ),
        {"user_id": user_id, "plan_id": plan_id},
    )
    await db_session.execute(
        text("UPDATE public.suscripcion SET created_at=:created_at WHERE suscripcion_id=:id"),
        {
            "created_at": datetime.combine(month_start, datetime.min.time(), tzinfo=UTC)
            + timedelta(hours=12),
            "id": subscription_id,
        },
    )
    await db_session.commit()

    try:
        async with api_client(settings) as admin:
            await _login_admin(admin, admin_email, admin_secret)
            response = await admin.get(_ENDPOINT)

        assert response.status_code == 200, response.text
        payload = response.json()
        assert set(payload) == {"totals", "monthly"}
        assert payload["totals"] == {
            "active_users": 2,
            "registered_companies": 0,
            "active_subscriptions": 1,
            "validated_professionals": 0,
        }
        assert len(payload["monthly"]) == 12
        current_month = month_start.strftime("%Y-%m")
        month = next(item for item in payload["monthly"] if item["month"] == current_month)
        assert month == {"month": current_month, "registrations": 1, "subscriptions": 1}
        previous_month_label = previous_month_start.strftime("%Y-%m")
        previous_month = next(
            item for item in payload["monthly"] if item["month"] == previous_month_label
        )
        assert previous_month == {
            "month": previous_month_label,
            "registrations": 1,
            "subscriptions": 0,
        }
        assert all(
            set(item) == {"month", "registrations", "subscriptions"} for item in payload["monthly"]
        )
        private_fields = {
            "nombres",
            "apellidos",
            "correo",
            "usuario_id",
            "empresa_id",
            "ruc",
            "monto",
        }
        assert private_fields.isdisjoint(
            payload.keys() | payload["totals"].keys() | payload["monthly"][0].keys()
        )
        assert email not in response.text
        assert "@" not in response.text
    finally:
        await cleanup_user(db_session, user_id)
        await cleanup_user(db_session, previous_user_id)
        await cleanup_user(db_session, admin_id)
