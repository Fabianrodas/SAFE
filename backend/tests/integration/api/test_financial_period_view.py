"""Month, YTD and MAT views over confirmed closes."""

from datetime import date
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.periods import sumar_meses
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_comparisons import _save_record
from tests.integration.api.test_financial_confirmation import (
    _active_close_values,
    _cleanup_confirmed,
    _confirm,
)
from tests.integration.api.test_financial_drafts import _register_company, _use_services_cluster

CORTE = date(2026, 10, 1)


async def test_period_view_adds_flows_and_reports_missing_history(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    other_company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)

            async def close(period: date, income: str) -> None:
                saved = await _save_record(
                    client,
                    company_id,
                    csrf,
                    period.isoformat(),
                    _active_close_values(
                        {
                            "INGRESOS_OPERACIONALES": income,
                            "GASTOS_ADMINISTRACION": "50.00",
                            "CUENTAS_COBRAR": "20.00",
                            "CUENTAS_PAGAR": "20.00",
                        }
                    ),
                )
                assert saved.status_code == 200, saved.text
                confirmed = await _confirm(client, company_id, saved.json()["id"], csrf)
                assert confirmed.status_code == 200, confirmed.text

            async def view(vista: str, **extra: str):
                return await client.get(
                    f"/api/v1/companies/{company_id}/financial-period-view",
                    params={"vista": vista, "corte": CORTE.isoformat(), **extra},
                )

            for offset in range(-11, 1):
                await close(sumar_meses(CORTE, offset), "200.00")
            await close(sumar_meses(CORTE, -12), "100.00")

            mes, ytd, mat = [(await view(v)).json() for v in ("MES", "YTD", "MAT")]
            dashboard = await client.get(f"/api/v1/companies/{company_id}/dashboard")
            bad_day = await view("MES", referencia="2025-10-15")
            bad_view = await view("SEMANA")
            other_company_id, _ = await _register_company(db_session, client, other_email)
            forbidden = await view("MES")

        def amounts(payload: dict) -> dict:
            return {row["codigo"]: row for row in payload["montos"]}

        def indicators(payload: dict) -> dict:
            return {row["codigo"]: row for row in payload["indicadores"]}

        assert amounts(mes)["INGRESOS"]["variacion_porcentual"] == "1.000000"
        assert amounts(mes)["UTILIDAD_NETA"]["actual"] == "150.00"
        assert mes["referencia"]["hasta"] == "2025-10-01"
        assert Decimal(indicators(mes)["REN_04"]["actual"]) == Decimal("0.75")
        assert Decimal(indicators(mes)["REN_04"]["variacion"]) == Decimal("0.25")

        assert amounts(ytd)["INGRESOS"]["actual"] == "2000.00"
        assert amounts(ytd)["INGRESOS"]["variacion"] is None
        assert len(ytd["referencia"]["meses_faltantes"]) == 9

        assert mat["actual"]["disponible"] is True
        assert mat["actual"]["desde"] == "2025-11-01"
        assert amounts(mat)["INGRESOS"]["actual"] == "2400.00"
        assert amounts(mat)["CAPITAL_TRABAJO"]["variacion"] == "0.00"
        # 20 owed over 200 a month is three days, also when twelve months are added.
        assert Decimal(indicators(mes)["GES_04"]["actual"]) == 3
        assert Decimal(indicators(mat)["GES_04"]["actual"]) == 3
        assert indicators(mat)["REN_04"]["estado_anterior"] == "SIN_DATO"

        assert dashboard.json()["kpis"]["income_change_percent"] == "100.00"
        assert dashboard.json()["financial"]["trend"][-1]["income_previous_year"] == "100.00"
        assert bad_day.status_code == bad_view.status_code == 422
        assert forbidden.status_code == 404
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_confirmed(db_session, other_company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)
