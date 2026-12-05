"""Company dashboard aggregate API contract and query budget."""

from calendar import monthrange
from datetime import date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from alembic import command
from sqlalchemy import create_engine, event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Settings, to_async_url
from tests.conftest import alembic_config, api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import (
    _active_close_values,
    _cleanup_confirmed,
    _confirm,
)
from tests.integration.api.test_financial_drafts import _register_company, _use_services_cluster


async def _save_record(client, company_id: str, csrf: str, period: str, income: str):
    return await client.put(
        f"/api/v1/companies/{company_id}/financial-drafts",
        json={
            "periodo": period,
            "valores": _active_close_values(
                {
                    "EFECTIVO": "1000.00",
                    "CAPITAL_SOCIAL": "1000.00",
                    "INGRESOS_OPERACIONALES": income,
                    "COSTO_VENTAS": "400.00",
                    "GASTOS_ADMINISTRACION": "100.00",
                    "IMPUESTO_RENTA": "0.00",
                }
            ),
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
            fiscal_period = date.today().replace(day=1)
            fiscal_period_end = fiscal_period.replace(
                day=monthrange(fiscal_period.year, fiscal_period.month)[1]
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(empresa_id,obligacion_id,periodo,periodo_hasta,periodicidad_aplicada,"
                    "fecha_limite,monto_estimado,estado,estado_monto) "
                    "VALUES (:company,:obligation,:period,:period_end,'MENSUAL',:due,125.50,"
                    "'PROXIMA','PENDIENTE_REVISION')"
                ),
                {
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "period": fiscal_period,
                    "period_end": fiscal_period_end,
                    "due": date.today() + timedelta(days=5),
                },
            )
            previous_period = fiscal_period - timedelta(days=1)
            previous_period = previous_period.replace(day=1)
            previous_period_end = previous_period.replace(
                day=monthrange(previous_period.year, previous_period.month)[1]
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(empresa_id,obligacion_id,periodo,periodo_hasta,periodicidad_aplicada,"
                    "fecha_limite,monto_estimado,estado,estado_monto,traza_monto) "
                    "VALUES (:company,:obligation,:period,:period_end,'MENSUAL',:due,75.25,"
                    "'PROXIMA','ESTIMADO','{}'::jsonb)"
                ),
                {
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "period": previous_period,
                    "period_end": previous_period_end,
                    "due": date.today() + timedelta(days=7),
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
        assert payload["obligations"]["upcoming_count"] == 2
        assert payload["obligations"]["items"][0]["name"] == "IVA de prueba"
        # Un monto histórico sin una fórmula trazable no se presenta como estimación válida.
        assert payload["obligations"]["items"][0]["estimated_amount"] is None
        assert payload["obligations"]["items"][1]["estimated_amount"] == "75.25"
    finally:
        await db_session.rollback()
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


async def test_dashboard_and_diagnostic_ignore_legacy_records_from_open_month(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    latest_record_id: str | None = None
    triggers_disabled = False
    current_month = datetime.now(ZoneInfo("America/Guayaquil")).date().replace(day=1)
    latest_closed = current_month - timedelta(days=1)
    latest_closed = latest_closed.replace(day=1)
    previous_closed = latest_closed - timedelta(days=1)
    previous_closed = previous_closed.replace(day=1)
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            older = await _save_record(
                client, company_id, csrf, previous_closed.isoformat(), "900.00"
            )
            latest = await _save_record(
                client, company_id, csrf, latest_closed.isoformat(), "1200.00"
            )
            assert older.status_code == latest.status_code == 200
            assert (await _confirm(client, company_id, older.json()["id"], csrf)).status_code == 200
            assert (
                await _confirm(client, company_id, latest.json()["id"], csrf)
            ).status_code == 200
            latest_record_id = latest.json()["id"]

            await db_session.execute(
                text("ALTER TABLE public.registro_financiero DISABLE TRIGGER USER")
            )
            triggers_disabled = True
            await db_session.execute(
                text(
                    "UPDATE public.registro_financiero SET periodo=:periodo "
                    "WHERE registro_financiero_id=:record_id"
                ),
                {"periodo": current_month, "record_id": UUID(latest_record_id)},
            )
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero ENABLE TRIGGER USER")
            )
            triggers_disabled = False
            await db_session.commit()

            dashboard = await client.get(f"/api/v1/companies/{company_id}/dashboard")
            diagnostic = await client.get(f"/api/v1/companies/{company_id}/diagnostic")
            records = await client.get("/api/v1/me/financial-records")

        assert dashboard.status_code == 200, dashboard.text
        assert dashboard.json()["financial"]["latest_period"] == previous_closed.isoformat()
        assert dashboard.json()["kpis"]["monthly_income"] == "900.00"
        assert diagnostic.status_code == 200, diagnostic.text
        assert diagnostic.json()["financial_record"]["periodo"] == previous_closed.isoformat()
        assert records.status_code == 200, records.text
        open_record = next(row for row in records.json() if row["id"] == latest_record_id)
        assert open_record["periodo_cerrado"] is False
        assert open_record["estado"] == "VIGENTE"
    finally:
        if triggers_disabled:
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero ENABLE TRIGGER USER")
            )
            await db_session.commit()
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_dashboard_and_financial_history_ignore_legacy_incomplete_closes(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    record_id: str | None = None
    triggers_disabled = False
    current_month = datetime.now(ZoneInfo("America/Guayaquil")).date().replace(day=1)
    closed_period = (current_month - timedelta(days=1)).replace(day=1)
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            saved = await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json={"periodo": closed_period.isoformat(), "valores": {"EFECTIVO": "1000.00"}},
                headers={"X-CSRF-Token": csrf},
            )
            assert saved.status_code == 200, saved.text
            record_id = saved.json()["id"]
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero DISABLE TRIGGER USER")
            )
            triggers_disabled = True
            await db_session.execute(
                text(
                    "UPDATE public.registro_financiero SET estado='VIGENTE' "
                    "WHERE registro_financiero_id=:record_id"
                ),
                {"record_id": UUID(record_id)},
            )
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero ENABLE TRIGGER USER")
            )
            triggers_disabled = False
            await db_session.commit()

            dashboard = await client.get(f"/api/v1/companies/{company_id}/dashboard")
            diagnostic = await client.get(f"/api/v1/companies/{company_id}/diagnostic")
            records = await client.get("/api/v1/me/financial-records")

        assert dashboard.status_code == 200, dashboard.text
        assert dashboard.json()["financial"]["has_data"] is False
        assert diagnostic.status_code == 200, diagnostic.text
        assert diagnostic.json()["status"] == "NO_FINANCIAL_DATA"
        assert records.status_code == 200, records.text
        legacy_record = next(row for row in records.json() if row["id"] == record_id)
        assert legacy_record["estado"] == "VIGENTE"
        assert legacy_record["cierre_completo"] is False
        assert legacy_record["calidad_datos"] == "CIERRE_INCOMPLETO"
    finally:
        if triggers_disabled:
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero ENABLE TRIGGER USER")
            )
            await db_session.commit()
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_financial_close_quality_migration_classifies_existing_records(
    migrated_database: str, db_session: AsyncSession
) -> None:
    _user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    complete_record_id: str | None = None
    incomplete_record_id: str | None = None
    triggers_disabled = False
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            complete = await _save_record(client, company_id, csrf, "2026-07-01", "1000.00")
            assert complete.status_code == 200, complete.text
            complete_record_id = complete.json()["id"]
            confirmed = await _confirm(client, company_id, complete_record_id, csrf)
            assert confirmed.status_code == 200, confirmed.text

            incomplete = await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json={"periodo": "2026-08-01", "valores": {"EFECTIVO": "1000.00"}},
                headers={"X-CSRF-Token": csrf},
            )
            assert incomplete.status_code == 200, incomplete.text
            incomplete_record_id = incomplete.json()["id"]
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero DISABLE TRIGGER USER")
            )
            triggers_disabled = True
            await db_session.execute(
                text(
                    "UPDATE public.registro_financiero SET estado='VIGENTE' "
                    "WHERE registro_financiero_id=:record_id"
                ),
                {"record_id": UUID(incomplete_record_id)},
            )
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero ENABLE TRIGGER USER")
            )
            triggers_disabled = False
            await db_session.commit()

        await db_session.close()
        config = alembic_config(migrated_database)
        command.downgrade(config, "0042_marketplace_lifecycle")
        command.upgrade(config, "head")
        engine = create_engine(migrated_database)
        try:
            with engine.connect() as connection:
                rows = connection.execute(
                    text(
                        "SELECT registro_financiero_id::text,cierre_completo "
                        "FROM public.registro_financiero "
                        "WHERE registro_financiero_id IN (:complete,:incomplete)"
                    ),
                    {"complete": complete_record_id, "incomplete": incomplete_record_id},
                ).all()
        finally:
            engine.dispose()

        assert dict(rows) == {complete_record_id: True, incomplete_record_id: False}
    finally:
        if triggers_disabled:
            await db_session.execute(
                text("ALTER TABLE public.registro_financiero ENABLE TRIGGER USER")
            )
            await db_session.commit()
        cleanup_engine = create_async_engine(to_async_url(migrated_database))
        try:
            async with async_sessionmaker(
                cleanup_engine, expire_on_commit=False
            )() as cleanup_session:
                await _cleanup_confirmed(cleanup_session, company_id)
                await _cleanup_registration(cleanup_session, _user_id, company_id)
        finally:
            await cleanup_engine.dispose()
