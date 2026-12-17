"""The Admin dashboard exposes bounded, aggregate-only platform metrics."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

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

    def all(self) -> list[dict[str, object]]:
        return [{"registrations": 0, "paid_subscriptions": 0, "plataforma_desde": None}] * 6


class _SessionSpy:
    def __init__(self, row: dict[str, object]) -> None:
        self.row = row
        self.statements: list[object] = []

    async def execute(self, statement: object, _params: object = None) -> _Result:
        self.statements.append(statement)
        return _Result(self.row)


@pytest.mark.asyncio
async def test_empty_aggregate_returns_four_zero_totals_and_twelve_zero_months() -> None:
    months = [
        {
            "month": f"2026-{month:02d}",
            "registrations": 0,
            "eligible_company_registrations": 0,
            "paid_conversions": 0,
            "paid_subscriptions": 0,
            "trial_subscriptions": 0,
            "simulated_subscriptions": 0,
        }
        for month in range(1, 13)
    ]
    session = _SessionSpy(
        {
            "active_users": 0,
            "registered_companies": 0,
            "active_subscriptions": 0,
            "trial_subscriptions": 0,
            "simulated_subscriptions": 0,
            "validated_professionals": 0,
            "monthly": months,
        }
    )

    result = await get_admin_dashboard_metrics(session)  # type: ignore[arg-type]

    assert result["totals"] == {
        "active_users": 0,
        "registered_companies": 0,
        "active_subscriptions": 0,
        "trial_subscriptions": 0,
        "simulated_subscriptions": 0,
        "validated_professionals": 0,
    }
    assert result["monthly"] == months
    assert [item["vista"] for item in result["comparisons"]] == ["MES", "YTD", "MAT"]
    assert all(item["registrations_previous"] is None for item in result["comparisons"])
    assert len(session.statements) == 2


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
            "trial_subscriptions": 0,
            "simulated_subscriptions": 0,
            "validated_professionals": 0,
        }
        assert len(payload["monthly"]) == 12
        assert all(
            item["registrations"] == 0 and item["paid_subscriptions"] == 0
            for item in payload["monthly"]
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
    await db_session.execute(
        text(
            "INSERT INTO public.pago (suscripcion_id,tipo_pago,monto,proveedor,"
            "referencia_transaccion,estado,fecha_confirmacion) "
            "VALUES (:subscription,'SUSCRIPCION',1,'SAFE_TEST_GATEWAY',:reference,"
            "'APROBADO',:confirmed)"
        ),
        {
            "subscription": subscription_id,
            "reference": f"dashboard-{subscription_id}",
            "confirmed": datetime.combine(month_start, datetime.min.time(), tzinfo=UTC)
            + timedelta(hours=13),
        },
    )
    await db_session.commit()

    try:
        async with api_client(settings) as admin:
            await _login_admin(admin, admin_email, admin_secret)
            response = await admin.get(_ENDPOINT)

        assert response.status_code == 200, response.text
        payload = response.json()
        assert set(payload) == {"totals", "monthly", "comparisons"}
        assert payload["comparisons"][0]["registrations"] == 1
        assert payload["comparisons"][2]["registrations"] == 2
        assert payload["comparisons"][0]["paid_subscriptions"] == 1
        assert payload["totals"] == {
            "active_users": 2,
            "registered_companies": 0,
            "active_subscriptions": 1,
            "trial_subscriptions": 0,
            "simulated_subscriptions": 0,
            "validated_professionals": 0,
        }
        assert len(payload["monthly"]) == 12
        current_month = month_start.strftime("%Y-%m")
        month = next(item for item in payload["monthly"] if item["month"] == current_month)
        assert month == {
            "month": current_month,
            "registrations": 1,
            "eligible_company_registrations": 0,
            "paid_conversions": 0,
            "paid_subscriptions": 1,
            "trial_subscriptions": 0,
            "simulated_subscriptions": 0,
        }
        previous_month_label = previous_month_start.strftime("%Y-%m")
        previous_month = next(
            item for item in payload["monthly"] if item["month"] == previous_month_label
        )
        assert previous_month == {
            "month": previous_month_label,
            "registrations": 1,
            "eligible_company_registrations": 1,
            "paid_conversions": 0,
            "paid_subscriptions": 0,
            "trial_subscriptions": 0,
            "simulated_subscriptions": 0,
        }
        assert all(
            set(item)
            == {
                "month",
                "registrations",
                "eligible_company_registrations",
                "paid_conversions",
                "paid_subscriptions",
                "trial_subscriptions",
                "simulated_subscriptions",
            }
            for item in payload["monthly"]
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


@pytest.mark.asyncio
async def test_dashboard_conversion_uses_mature_company_cohort_and_separates_trials_and_simulation(
    migrated_database: str, db_session: AsyncSession
) -> None:
    del migrated_database
    accounts: list[tuple[UUID, datetime]] = []
    cohort_at = await db_session.scalar(
        text("SELECT date_trunc('month',CURRENT_TIMESTAMP)-interval '2 months' +interval '1 day'")
    )
    plan_id = await db_session.scalar(
        text("SELECT plan_id FROM public.plan WHERE codigo='CORPORATIVO'")
    )
    try:
        for _ in range(10):
            user_id, _ = await create_user(db_session, role_code="EMPRESA")
            accounts.append((user_id, cohort_at))
            await db_session.execute(
                text("UPDATE public.usuario SET created_at=:created WHERE usuario_id=:id"),
                {"created": cohort_at, "id": user_id},
            )
        for index, state in ((0, "ACTIVA"), (1, "ACTIVA"), (2, "PRUEBA"), (3, "ACTIVA")):
            subscription_id = await db_session.scalar(
                text(
                    "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio) "
                    "VALUES (:user,:plan,:state,CURRENT_DATE) RETURNING suscripcion_id"
                ),
                {"user": accounts[index][0], "plan": plan_id, "state": state},
            )
            await db_session.execute(
                text("UPDATE public.suscripcion SET created_at=:created WHERE suscripcion_id=:id"),
                {"created": cohort_at + timedelta(days=1), "id": subscription_id},
            )
            if index in (0, 1, 3):
                provider = "SAFE_MOCK" if index == 3 else "SAFE_TEST_GATEWAY"
                await db_session.execute(
                    text(
                        "INSERT INTO public.pago (suscripcion_id,tipo_pago,monto,proveedor,"
                        "referencia_transaccion,estado,fecha_confirmacion) VALUES "
                        "(:subscription,'SUSCRIPCION',12.50,:provider,:reference,'APROBADO',:confirmed)"
                    ),
                    {
                        "subscription": subscription_id,
                        "provider": provider,
                        "reference": f"cohort-{subscription_id}",
                        "confirmed": cohort_at + timedelta(days=10),
                    },
                )
        await db_session.commit()

        result = await get_admin_dashboard_metrics(db_session)
        month = cohort_at.strftime("%Y-%m")
        bucket = next(item for item in result["monthly"] if item["month"] == month)
        assert bucket["eligible_company_registrations"] == 10
        assert bucket["paid_conversions"] == 2
        assert bucket["paid_subscriptions"] == 2
        assert bucket["trial_subscriptions"] == 1
        assert bucket["simulated_subscriptions"] == 1
        assert result["totals"]["active_subscriptions"] == 2
        assert result["totals"]["trial_subscriptions"] == 1
        assert result["totals"]["simulated_subscriptions"] == 1
    finally:
        for user_id, _ in accounts:
            await cleanup_user(db_session, user_id)
