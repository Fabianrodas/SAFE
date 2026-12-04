"""Authenticated history and applicable benchmark comparisons."""

from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import (
    _active_close_values,
    _cleanup_confirmed,
    _confirm,
)
from tests.integration.api.test_financial_drafts import (
    _register_company,
    _use_services_cluster,
)


async def _save_record(client, company_id: str, csrf: str, period: str, values: dict[str, str]):
    return await client.put(
        f"/api/v1/companies/{company_id}/financial-drafts",
        json={"periodo": period, "valores": values},
        headers={"X-CSRF-Token": csrf},
    )


async def test_comparison_uses_saved_results_and_benchmark_valid_for_record_period(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    other_company_id: str | None = None
    benchmark_ids: list[UUID] = []
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            first = await _save_record(
                client,
                company_id,
                csrf,
                "2026-07-01",
                _active_close_values({"CUENTAS_PAGAR": "50.00", "CAPITAL_SOCIAL": "50.00"}),
            )
            second = await _save_record(
                client,
                company_id,
                csrf,
                "2026-10-01",
                _active_close_values({"CUENTAS_PAGAR": "20.00", "CAPITAL_SOCIAL": "80.00"}),
            )
            first_confirmed = await _confirm(client, company_id, first.json()["id"], csrf)
            second_confirmed = await _confirm(client, company_id, second.json()["id"], csrf)

            record_context = (
                (
                    await db_session.execute(
                        text(
                            "SELECT cluster_id_snapshot,tamano_empresa_snapshot::text AS size "
                            "FROM public.registro_financiero WHERE registro_financiero_id=:id"
                        ),
                        {"id": UUID(second.json()["id"])},
                    )
                )
                .mappings()
                .one()
            )
            for reference, valid_until in (
                ("2026-06-01", "2026-06-30"),
                ("2026-08-01", None),
                ("2026-11-01", None),
            ):
                benchmark_id = await db_session.scalar(
                    text(
                        "INSERT INTO public.benchmark_indicador "
                        "(indicador_id,cluster_id,banda_tamano,periodo_referencia,fuente,"
                        "percentil_10,percentil_25,percentil_50,percentil_75,percentil_90,"
                        "cantidad_muestra,vigente_desde,vigente_hasta,activo) "
                        "SELECT indicador.indicador_id,:cluster,"
                        "CAST(:size AS public.tamano_empresa_enum),"
                        "CAST(:reference AS date),'Fuente de prueba validada',1,2,3,4,5,100,"
                        "CAST(:reference AS date),CAST(:valid_until AS date),true "
                        "FROM public.indicador WHERE indicador.codigo='LIQ_01' "
                        "RETURNING benchmark_id"
                    ),
                    {
                        "cluster": record_context["cluster_id_snapshot"],
                        "size": record_context["size"],
                        "reference": date.fromisoformat(reference),
                        "valid_until": date.fromisoformat(valid_until) if valid_until else None,
                    },
                )
                assert benchmark_id is not None
                benchmark_ids.append(benchmark_id)
            await db_session.commit()

            compare = await client.get(
                f"/api/v1/companies/{company_id}/financial-record-comparison",
                params={"record_a_id": first.json()["id"], "record_b_id": second.json()["id"]},
            )
            reverse = await client.get(
                f"/api/v1/companies/{company_id}/financial-record-comparison",
                params={"record_a_id": second.json()["id"], "record_b_id": first.json()["id"]},
            )
            same_record = await client.get(
                f"/api/v1/companies/{company_id}/financial-record-comparison",
                params={"record_a_id": first.json()["id"], "record_b_id": first.json()["id"]},
            )
            indicators = await client.get(
                f"/api/v1/companies/{company_id}/financial-records/{first.json()['id']}/indicators"
            )
            history = await client.get(
                f"/api/v1/companies/{company_id}/financial-indicator-history",
                params={"limit": 12},
            )
            invalid_limit = await client.get(
                f"/api/v1/companies/{company_id}/financial-indicator-history",
                params={"limit": 25},
            )
            other_company_id, _ = await _register_company(db_session, client, other_email)
            cross_company = await client.get(
                f"/api/v1/companies/{company_id}/financial-record-comparison",
                params={"record_a_id": first.json()["id"], "record_b_id": second.json()["id"]},
            )
            cross_company_history = await client.get(
                f"/api/v1/companies/{company_id}/financial-indicator-history"
            )

        assert first_confirmed.status_code == 200
        assert second_confirmed.status_code == 200
        assert compare.status_code == 200, compare.text
        assert same_record.status_code == 422
        assert same_record.json()["error"]["code"] == "FINANCIAL_COMPARISON_RECORDS_MUST_DIFFER"
        assert indicators.status_code == 200
        assert history.status_code == 200
        assert invalid_limit.status_code == 422
        assert len(history.json()) == 2
        assert history.json()[0]["id"] == second.json()["id"]
        assert any(item["codigo"] == "LIQ_01" for item in history.json()[0]["indicadores"])
        payload = compare.json()
        assert payload["periodo_a"]["id"] == first.json()["id"]
        assert payload["periodo_b"]["id"] == second.json()["id"]
        liquidity = next(row for row in payload["indicadores"] if row["codigo"] == "LIQ_01")
        assert Decimal(liquidity["a"]["valor"]) == Decimal("2.000000")
        assert Decimal(liquidity["b"]["valor"]) == Decimal("5.000000")
        assert Decimal(liquidity["variacion"]) == Decimal("3.000000")
        assert Decimal(liquidity["variacion_porcentual"]) == Decimal("1.5")
        assert liquidity["benchmark"]["periodo_referencia"] == "2026-08-01"
        assert liquidity["benchmark"]["cantidad_muestra"] == 100
        assert liquidity["benchmark"]["percentil_estimado"] == "90.000"
        assert reverse.status_code == 200, reverse.text
        reverse_liquidity = next(
            row for row in reverse.json()["indicadores"] if row["codigo"] == "LIQ_01"
        )
        assert reverse_liquidity["benchmark"] is None
        assert cross_company.status_code == 404
        assert cross_company_history.status_code == 404

    finally:
        if benchmark_ids:
            await db_session.execute(
                text(
                    "DELETE FROM public.benchmark_indicador WHERE benchmark_id IN :ids"
                ).bindparams(bindparam("ids", expanding=True)),
                {"ids": benchmark_ids},
            )
            await db_session.commit()
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_confirmed(db_session, other_company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)
