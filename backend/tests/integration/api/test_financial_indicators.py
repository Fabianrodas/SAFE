"""Persisted, versioned financial indicator results."""

from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import (
    _active_close_values,
    _cleanup_confirmed,
    _confirm,
    _register_company,
    _save_draft,
    _use_services_cluster,
)


async def test_migration_seeds_validated_catalog_and_compatibility_thresholds(
    migrated_database: str, db_session: AsyncSession
) -> None:
    indicator_count = await db_session.scalar(
        text(
            "SELECT count(*) FROM public.indicador WHERE activo AND formula_validada AND fase='MVP'"
        )
    )
    magnitude_count = await db_session.scalar(
        text("SELECT count(*) FROM public.magnitud_derivada WHERE activo AND formula_validada")
    )
    threshold_count = await db_session.scalar(
        text(
            "SELECT count(*) FROM public.indicador WHERE codigo IN ('LIQ_01','LIQ_02','SOL_01',"
            "'SOL_02','SOL_03','SOL_04','SOL_05','SOL_06','SOL_07','GES_01','GES_02','GES_03',"
            "'GES_04','GES_06','GES_07','REN_01','REN_02','REN_03','REN_04','REN_05','REN_07',"
            "'REN_08','REN_09') AND umbral_bueno IS NOT NULL AND umbral_regular IS NOT NULL "
            "AND mejor_si_mayor IS NOT NULL"
        )
    )

    assert indicator_count == 23
    assert magnitude_count == 12
    assert threshold_count == 23


async def test_confirmed_record_persists_formula_version_and_calculated_indicators(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(
                client,
                company_id,
                csrf,
                _active_close_values(
                    {
                        "EFECTIVO": "100.00",
                        "CUENTAS_COBRAR": "50.00",
                        "INVENTARIOS": "20.00",
                        "OTROS_ACTIVOS_CORRIENTES": "30.00",
                        "ACTIVO_FIJO_NETO": "100.00",
                        "CUENTAS_PAGAR": "40.00",
                        "DEUDA_CORTO_PLAZO": "10.00",
                        "DEUDA_LARGO_PLAZO": "50.00",
                        "CAPITAL_SOCIAL": "100.00",
                        "RESULTADOS_ACUMULADOS": "100.00",
                        "INGRESOS_OPERACIONALES": "1000.00",
                        "COSTO_VENTAS": "500.00",
                        "GASTOS_ADMINISTRACION": "100.00",
                        "GASTOS_VENTAS": "50.00",
                        "GASTOS_FINANCIEROS": "20.00",
                        "IMPUESTO_RENTA": "30.00",
                    }
                ),
            )
            record_id = draft.json()["id"]
            unavailable_until_confirmed = await client.get(
                f"/api/v1/companies/{company_id}/financial-records/{record_id}/indicators"
            )
            confirmed = await _confirm(client, company_id, record_id, csrf)
            persisted = await client.get(
                f"/api/v1/companies/{company_id}/financial-records/{record_id}/indicators"
            )
            repeated = await _confirm(client, company_id, record_id, csrf)

        assert unavailable_until_confirmed.status_code == 409
        assert unavailable_until_confirmed.json()["error"]["code"] == (
            "FINANCIAL_INDICATORS_NOT_AVAILABLE"
        )
        assert confirmed.status_code == 200, confirmed.text
        assert len(confirmed.json()["indicadores"]) == 23
        assert persisted.status_code == 200
        indicators = {row["codigo"]: row for row in persisted.json()}
        assert len(indicators) == 23
        assert Decimal(str(indicators["LIQ_01"]["valor"])) == Decimal("4.000000")
        assert indicators["LIQ_01"]["semaforo"] == "VERDE"
        assert indicators["LIQ_01"]["estado_calculo"] == "CALCULADO"
        assert Decimal(str(indicators["GES_04"]["valor"])) == Decimal("1.500000")
        assert indicators["GES_04"]["version_formula"] == "2.0"
        assert indicators["GES_04"]["formula"] == "CUENTAS_COBRAR * 30 / INGRESOS_OPERACIONALES"
        assert indicators["LIQ_01"]["version_formula"] == "1.0"
        assert indicators["LIQ_01"]["formula"] == "ACTIVO_CORRIENTE / PASIVO_CORRIENTE"
        assert len(indicators["LIQ_01"]["magnitudes"]) == 12
        assert repeated.status_code == 200
        repeated_by_code = {row["codigo"]: row for row in repeated.json()["indicadores"]}
        assert {
            code: (
                row["valor"],
                row["semaforo"],
                row["estado_calculo"],
                row["version_formula"],
                row["formula"],
            )
            for code, row in repeated_by_code.items()
        } == {
            code: (
                row["valor"],
                row["semaforo"],
                row["estado_calculo"],
                row["version_formula"],
                row["formula"],
            )
            for code, row in indicators.items()
        }

        persisted_row = (
            (
                await db_session.execute(
                    text(
                        "SELECT result.valor,result.version_formula,result.formula_snapshot,"
                        "jsonb_array_length(result.magnitudes_snapshot) AS magnitude_count "
                        "FROM public.resultado_indicador result "
                        "JOIN public.indicador indicator USING (indicador_id) "
                        "WHERE result.registro_financiero_id=:record_id "
                        "AND indicator.codigo='LIQ_01'"
                    ),
                    {"record_id": UUID(record_id)},
                )
            )
            .mappings()
            .one()
        )
        assert persisted_row["valor"] == Decimal("4.000000")
        assert persisted_row["version_formula"] == "1.0"
        assert persisted_row["formula_snapshot"] == indicators["LIQ_01"]["formula"]
        assert persisted_row["magnitude_count"] == 12
        with pytest.raises(DBAPIError):
            await db_session.execute(
                text(
                    "UPDATE public.resultado_indicador SET formula_snapshot='changed' "
                    "WHERE registro_financiero_id=:record_id"
                ),
                {"record_id": UUID(record_id)},
            )
        await db_session.rollback()
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_zero_denominators_are_persisted_as_uninterpretable_not_zero(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(
                client,
                company_id,
                csrf,
                _active_close_values(
                    {
                        "EFECTIVO": "0.00",
                        "CAPITAL_SOCIAL": "0.00",
                        "INGRESOS_OPERACIONALES": "0.00",
                        "CAPEX": "1.00",
                    }
                ),
            )
            confirmed = await _confirm(client, company_id, draft.json()["id"], csrf)

        assert confirmed.status_code == 200, confirmed.text
        indicators = {row["codigo"]: row for row in confirmed.json()["indicadores"]}
        assert len(indicators) == 23
        for code in ("LIQ_01", "LIQ_02", "SOL_01", "GES_04", "REN_04"):
            assert indicators[code]["valor"] is None
            assert indicators[code]["semaforo"] == "NO_DISPONIBLE"
            assert indicators[code]["estado_calculo"] == "NO_INTERPRETABLE"

        row = (
            (
                await db_session.execute(
                    text(
                        "SELECT valor,semaforo::text AS semaforo,estado_calculo "
                        "FROM public.resultado_indicador result "
                        "JOIN public.indicador indicator USING (indicador_id) "
                        "WHERE result.registro_financiero_id=:record_id "
                        "AND indicator.codigo='LIQ_01'"
                    ),
                    {"record_id": UUID(draft.json()["id"])},
                )
            )
            .mappings()
            .one()
        )
        assert row["valor"] is None
        assert row["semaforo"] == "NO_DISPONIBLE"
        assert row["estado_calculo"] == "NO_INTERPRETABLE"
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_negative_equity_ratios_are_not_presented_as_positive_health(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(
                client,
                company_id,
                csrf,
                _active_close_values(
                    {
                        "EFECTIVO": "100.00",
                        "CUENTAS_PAGAR": "150.00",
                        "CAPITAL_SOCIAL": "10.00",
                        "RESULTADOS_ACUMULADOS": "-60.00",
                        "INGRESOS_OPERACIONALES": "1000.00",
                        "GASTOS_ADMINISTRACION": "100.00",
                    }
                ),
            )
            record_id = draft.json()["id"]
            await _confirm(client, company_id, record_id, csrf)
            response = await client.get(
                f"/api/v1/companies/{company_id}/financial-records/{record_id}/indicators"
            )
            diagnostic = await client.get(f"/api/v1/companies/{company_id}/diagnostic")

        assert response.status_code == 200, response.text
        rows = {row["codigo"]: row for row in response.json()}
        for code in ("SOL_02", "SOL_07", "REN_05", "REN_08"):
            assert rows[code]["valor"] is None
            assert rows[code]["semaforo"] == "NO_DISPONIBLE"
            assert rows[code]["estado_calculo"] == "NO_INTERPRETABLE"
        diagnostic_payload = diagnostic.json()
        assert diagnostic.status_code == 200, diagnostic.text
        assert diagnostic_payload["semaphore_counts"]["no_interpretable"] >= 4
        assert sum(diagnostic_payload["semaphore_counts"].values()) == 23
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
