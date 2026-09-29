"""Company dashboard aggregate API contract and query budget."""

from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import (
    _cleanup_confirmed,
    _confirm,
)
from tests.integration.api.test_financial_drafts import _register_company, _use_services_cluster


async def _save_record(client, company_id: str, csrf: str, period: str, income: str):
    return await client.put(
        f"/api/v1/companies/{company_id}/financial-drafts",
        json={
            "periodo": period,
            "valores": {
                "EFECTIVO": "1000.00",
                "CAPITAL_SOCIAL": "1000.00",
                "INGRESOS_OPERACIONALES": income,
                "COSTO_VENTAS": "400.00",
                "GASTOS_ADMINISTRACION": "100.00",
                "IMPUESTO_RENTA": "0.00",
            },
        },
        headers={"X-CSRF-Token": csrf},
    )


async def test_company_dashboard_returns_owned_empty_state_with_bounded_queries(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    other_company_id: str | None = None
    select_statements: list[str] = []

    def count_selects(app) -> None:
        engine = app.state.db_engine.sync_engine
        event.listen(
            engine,
            "before_cursor_execute",
            lambda _conn, _cursor, statement, _params, _context, _many: (
                select_statements.append(statement)
                if statement.lstrip().lower().startswith("select")
                else None
            ),
        )

    try:
        async with api_client(settings, configure=count_selects) as client:
            unauthenticated = await client.get(
                "/api/v1/companies/00000000-0000-0000-0000-000000000001/dashboard"
            )
            company_id, _csrf = await _register_company(db_session, client, email)
            select_statements.clear()
            empty = await client.get(f"/api/v1/companies/{company_id}/dashboard")
            dashboard_select_count = len(select_statements)
            other_company_id, _ = await _register_company(db_session, client, other_email)
            forbidden = await client.get(f"/api/v1/companies/{company_id}/dashboard")

        assert unauthenticated.status_code == 401
        assert empty.status_code == 200, empty.text
        payload = empty.json()
        assert payload["company_id"] == company_id
        assert payload["financial"]["has_data"] is False
        assert payload["financial"]["latest_period"] is None
        assert payload["financial"]["trend"] == []
        assert payload["indicators"] == []
        assert payload["obligations"]["items"] == []
        assert payload["kpis"]["monthly_income"] is None
        assert dashboard_select_count <= 5
        assert forbidden.status_code == 404
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_confirmed(db_session, other_company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)


async def test_company_dashboard_uses_saved_financials_and_obligations(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    obligation_id: UUID | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            first = await _save_record(client, company_id, csrf, "2026-07-01", "1000.00")
            second = await _save_record(client, company_id, csrf, "2026-08-01", "1200.00")
            assert first.status_code == second.status_code == 200
            assert (await _confirm(client, company_id, first.json()["id"], csrf)).status_code == 200
            second_confirmed = await _confirm(client, company_id, second.json()["id"], csrf)
            assert second_confirmed.status_code == 200

            obligation_id = await db_session.scalar(
                text(
                    "INSERT INTO public.obligacion (codigo,nombre,categoria,periodicidad) "
                    "VALUES ('DASH_TEST_IVA','IVA de prueba','TRIBUTARIA','MENSUAL') "
                    "RETURNING obligacion_id"
                )
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(empresa_id,obligacion_id,periodo,fecha_limite,monto_estimado,estado) "
                    "VALUES (:company,:obligation,:period,:due,125.50,'PROXIMA')"
                ),
                {
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "period": date.today().replace(day=1),
                    "due": date.today() + timedelta(days=5),
                },
            )
            await db_session.commit()
            response = await client.get(f"/api/v1/companies/{company_id}/dashboard")

        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["financial"]["has_data"] is True
        assert payload["financial"]["latest_period"] == "2026-08-01"
        assert payload["kpis"]["monthly_income"] == "1200.00"
        assert payload["kpis"]["working_capital"] == "1000.00"
        assert [point["period"] for point in payload["financial"]["trend"]] == [
            "2026-07-01",
            "2026-08-01",
        ]
        assert payload["financial"]["trend"][-1]["expenses"] == "500.00"
        assert any(row["code"] == "LIQ_01" for row in payload["indicators"])
        assert payload["obligations"]["upcoming_count"] == 1
        assert payload["obligations"]["items"][0]["name"] == "IVA de prueba"
        assert payload["obligations"]["items"][0]["estimated_amount"] == "125.50"
    finally:
        if obligation_id is not None and company_id is not None:
            await db_session.execute(
                text("DELETE FROM public.obligacion_empresa WHERE empresa_id=:company"),
                {"company": UUID(company_id)},
            )
            await db_session.execute(
                text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
                {"id": obligation_id},
            )
            await db_session.commit()
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
