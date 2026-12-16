"""D65: escenarios iniciales del simulador y listado del historial.

Las fórmulas cerradas cargadas para el Admin deben dar lo mismo que el cálculo
mes a mes que hacía el frontend; se comprueba contra una reimplementación
iterativa independiente.
"""

from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from alembic import command
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import alembic_config, api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_drafts import _register_company

SBU = Decimal("482")


def _hiring_reference(i: dict[str, Decimal]) -> dict[str, Decimal]:
    """Cálculo independiente: aporte descontado, décimos mensuales y sin utilidades."""
    salary, hires, months = i["salarioMensual"], i["numeroContrataciones"], int(i["mesesSimular"])
    fixed = salary * Decimal("1.1215") + salary / 12 + SBU / 12 + i["otrosBeneficios"]
    labor = income = Decimal(0)
    for t in range(1, months + 1):
        labor += (fixed + (salary * Decimal("0.0833") if t > 12 else 0)) * hires
        ramp = min(Decimal(t) / i["mesesProductividadPlena"], Decimal(1))
        income += hires * i["ingresoAdicionalEsperado"] * ramp
    cost = labor + i["costoReclutamiento"]
    return {
        "COSTO_MENSUAL_CONTRATACION": labor / (months * hires),
        "COSTO_TOTAL": cost,
        "INGRESO_ADICIONAL": income,
        "IMPACTO_NETO": income - cost,
    }


def _sales_reference(i: dict[str, Decimal]) -> dict[str, Decimal]:
    """Cálculo mes a mes equivalente a simularAumentoVentas del frontend."""
    cost = income = Decimal(0)
    for t in range(1, int(i["mesesSimular"]) + 1):
        month_income = i["ingresosMensualesBase"] * i["incrementoPct"] / 100 * t
        income += month_income
        cost += (
            month_income * i["pctCostoVariable"] / 100
            + i["gastoOperativoAdicional"]
            + (i["inversionInicial"] if t == 1 else 0)
        )
    return {"INGRESO_ADICIONAL": income, "COSTO_TOTAL": cost, "IMPACTO_NETO": income - cost}


HIRING = {
    "numeroContrataciones": Decimal(2),
    "salarioMensual": Decimal(600),
    "mesesSimular": Decimal(14),
    "costoReclutamiento": Decimal(300),
    "otrosBeneficios": Decimal(20),
    "ingresoAdicionalEsperado": Decimal(1500),
    "mesesProductividadPlena": Decimal(4),
    "aporteAsumidoEmpresa": Decimal(0),
    "decimosAcumulados": Decimal(0),
    "inicioEnMeses": Decimal(1),
    "mesesTrabajadosAntes": Decimal(0),
    "reparteUtilidades": Decimal(0),
}
SALES = {
    "ingresosMensualesBase": Decimal(10000),
    "incrementoPct": Decimal(5),
    "mesesSimular": Decimal(12),
    "inversionInicial": Decimal(500),
    "gastoOperativoAdicional": Decimal(100),
    "pctCostoVariable": Decimal(40),
}


async def _cleanup(session: AsyncSession, user_id: UUID, company_id: str | None) -> None:
    for table in ("entrada_simulacion", "resultado_simulacion", "simulacion"):
        await session.execute(text(f"ALTER TABLE public.{table} DISABLE TRIGGER USER"))
    try:
        if company_id is not None:
            ids = (
                (
                    await session.execute(
                        text("SELECT simulacion_id FROM public.simulacion WHERE empresa_id=:id"),
                        {"id": UUID(company_id)},
                    )
                )
                .scalars()
                .all()
            )
            for table in ("resultado_simulacion", "entrada_simulacion", "simulacion"):
                await session.execute(
                    text(f"DELETE FROM public.{table} WHERE simulacion_id=ANY(:ids)"),  # noqa: S608
                    {"ids": list(ids)},
                )
    finally:
        for table in ("entrada_simulacion", "resultado_simulacion", "simulacion"):
            await session.execute(text(f"ALTER TABLE public.{table} ENABLE TRIGGER USER"))
    await session.execute(
        text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
    )
    await _cleanup_registration(session, user_id, company_id)


def _values(response_json: dict) -> dict[str, Decimal]:
    return {item["codigo"]: Decimal(str(item["value"])) for item in response_json["results"]}


@pytest.mark.asyncio
async def test_initial_scenarios_match_the_previous_frontend_calculation(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    company_id: str | None = None
    try:
        async with api_client(Settings(_env_file=None, database_url=migrated_database)) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            catalog = await client.get("/api/v1/simulation-scenarios")
            assert catalog.status_code == 200, catalog.text
            by_code = {item["codigo"]: item for item in catalog.json()}
            assert {"CONTRATACION_PERSONAL", "AUMENTO_VENTAS"} <= set(by_code)

            detail = await client.get(
                f"/api/v1/simulation-scenarios/{by_code['CONTRATACION_PERSONAL']['id']}"
            )
            variables = {v["codigo"]: v for v in detail.json()["variables"]}
            assert set(variables) == set(HIRING)
            assert Decimal(str(variables["mesesSimular"]["valor_minimo"])) == 12
            assert Decimal(str(variables["mesesSimular"]["valor_maximo"])) == 36
            assert Decimal(str(variables["mesesProductividadPlena"]["valor_maximo"])) == 12
            assert Decimal(str(variables["salarioMensual"]["valor_minimo"])) == SBU
            assert "porcentajeFondosReserva" not in variables

            for code, inputs, reference in (
                ("CONTRATACION_PERSONAL", HIRING, _hiring_reference(HIRING)),
                ("AUMENTO_VENTAS", SALES, _sales_reference(SALES)),
            ):
                run = await client.post(
                    f"/api/v1/companies/{company_id}/simulations",
                    json={
                        "scenario_id": by_code[code]["id"],
                        "inputs": {key: float(value) for key, value in inputs.items()},
                    },
                    headers={"X-CSRF-Token": csrf},
                )
                assert run.status_code == 201, run.text
                values = _values(run.json())
                assert set(values) == set(reference)
                for key, expected in reference.items():
                    assert abs(values[key] - expected) <= Decimal("0.03"), (
                        code,
                        key,
                        values[key],
                        expected,
                    )
                if code == "CONTRATACION_PERSONAL":
                    parameters = run.json()["parametros_sistema"]
                    assert parameters[0] == {
                        "codigo": "SBU_VIGENTE",
                        "nombre": "Salario básico unificado",
                        "valor": "482",
                        "unidad": "USD",
                        "fuente": "https://www.trabajo.gob.ec/wp-content/uploads/downloads/2026/01/ACUERDO-MINISTERIAL-MDT-2025-195.pdf#page=3",
                        "vigente_desde": "2026-01-01",
                        "vigente_hasta": "2026-12-31",
                    }
                    assert {p["codigo"]: p["valor"] for p in parameters[1:]} == {
                        "APORTE_PATRONAL_PCT": "11.15",
                        "IECE_SECAP_PCT": "1.00",
                        "APORTE_PERSONAL_PCT": "9.45",
                        "FONDO_RESERVA_PCT": "8.33",
                        "MESES_FONDO_RESERVA": "2",
                    }
                    assert all(p["fuente"].startswith("https://") for p in parameters)
                    stored = (
                        await db_session.execute(
                            text(
                                "SELECT parametros_snapshot FROM public.simulacion "
                                "WHERE simulacion_id=:id"
                            ),
                            {"id": UUID(run.json()["id"])},
                        )
                    ).scalar_one()
                    assert stored == run.json()["parametros_sistema"]

            await db_session.commit()
            await db_session.close()
            config = alembic_config(migrated_database)
            with pytest.raises(DBAPIError, match="No se puede retirar la trazabilidad"):
                command.downgrade(config, "0050_obligation_amount_trace")
            command.upgrade(config, "head")
    finally:
        await _cleanup(db_session, user_id, company_id)


@pytest.mark.asyncio
async def test_reserve_fund_cost_starts_after_twelve_projected_months(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    company_id: str | None = None
    try:
        async with api_client(Settings(_env_file=None, database_url=migrated_database)) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            scenarios = {
                item["codigo"]: item["id"]
                for item in (await client.get("/api/v1/simulation-scenarios")).json()
            }
            runs = []
            for months in (12, 13):
                inputs = HIRING | {"mesesSimular": Decimal(months)}
                run = await client.post(
                    f"/api/v1/companies/{company_id}/simulations",
                    json={
                        "scenario_id": scenarios["CONTRATACION_PERSONAL"],
                        "inputs": {key: float(value) for key, value in inputs.items()},
                    },
                    headers={"X-CSRF-Token": csrf},
                )
                assert run.status_code == 201, run.text
                runs.append(run.json())

            outputs = [_values(run)["COSTO_MENSUAL_CONTRATACION"] for run in runs]
            assert outputs[0] == Decimal("783.0667")
            assert abs(outputs[1] - Decimal("786.9113")) <= Decimal("0.001")
            snapshots = [
                {parameter["codigo"]: parameter["valor"] for parameter in run["parametros_sistema"]}
                for run in runs
            ]
            assert snapshots[0]["MESES_FONDO_RESERVA"] == "0"
            assert snapshots[1]["MESES_FONDO_RESERVA"] == "1"
    finally:
        await _cleanup(db_session, user_id, company_id)


@pytest.mark.asyncio
async def test_company_lists_its_own_simulation_history_newest_first(
    migrated_database: str, db_session: AsyncSession
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    company_id: str | None = None
    other_company: str | None = None
    try:
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as other:
            other_company, _ = await _register_company(db_session, other, other_email)
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, owner_email)
            empty = await client.get(f"/api/v1/companies/{company_id}/simulations")
            assert empty.status_code == 200, empty.text
            assert empty.json() == {"items": [], "total": 0, "page": 1, "page_size": 20}

            scenarios = {
                s["codigo"]: s["id"]
                for s in (await client.get("/api/v1/simulation-scenarios")).json()
            }
            created = []
            for _ in range(12):
                run = await client.post(
                    f"/api/v1/companies/{company_id}/simulations",
                    json={
                        "scenario_id": scenarios["AUMENTO_VENTAS"],
                        "inputs": {key: float(value) for key, value in SALES.items()},
                    },
                    headers={"X-CSRF-Token": csrf},
                )
                assert run.status_code == 201
                created.append(run.json()["id"])

            page = await client.get(
                f"/api/v1/companies/{company_id}/simulations", params={"page": 1, "page_size": 2}
            )
            assert page.status_code == 200
            body = page.json()
            assert body["total"] == 12
            assert [item["id"] for item in body["items"]] == created[::-1][:2]
            assert body["items"][0]["results"] and body["items"][0]["inputs"]
            second = await client.get(
                f"/api/v1/companies/{company_id}/simulations", params={"page": 2, "page_size": 2}
            )
            assert [item["id"] for item in second.json()["items"]] == created[::-1][2:4]
            oldest = await client.get(f"/api/v1/companies/{company_id}/simulations/{created[0]}")
            assert oldest.status_code == 200
            assert oldest.json()["id"] == created[0]

            foreign = await client.get(f"/api/v1/companies/{other_company}/simulations")
            assert foreign.status_code == 404
            unknown = await client.get(f"/api/v1/companies/{uuid4()}/simulations")
            assert unknown.status_code == 404
            too_big = await client.get(
                f"/api/v1/companies/{company_id}/simulations", params={"page_size": 51}
            )
            assert too_big.status_code == 422
        async with api_client(settings) as anonymous:
            assert (
                await anonymous.get(f"/api/v1/companies/{company_id}/simulations")
            ).status_code == 401
    finally:
        await _cleanup(db_session, owner_id, company_id)
        await _cleanup(db_session, other_id, other_company)


@pytest.mark.asyncio
async def test_hiring_detail_is_stored_exported_and_validated(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    company_id: str | None = None
    try:
        async with api_client(Settings(_env_file=None, database_url=migrated_database)) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            scenarios = {
                item["codigo"]: item["id"]
                for item in (await client.get("/api/v1/simulation-scenarios")).json()
            }
            url = f"/api/v1/companies/{company_id}/simulations"

            async def run(code: str, inputs: dict[str, Decimal]):
                return await client.post(
                    url,
                    json={
                        "scenario_id": scenarios[code],
                        "inputs": {key: float(value) for key, value in inputs.items()},
                    },
                    headers={"X-CSRF-Token": csrf},
                )

            options = {
                "aporteAsumidoEmpresa": Decimal(1),
                "decimosAcumulados": Decimal(1),
                "mesesTrabajadosAntes": Decimal(12),
                "reparteUtilidades": Decimal(1),
            }
            created = await run("CONTRATACION_PERSONAL", HIRING | options)
            assert created.status_code == 201, created.text
            detail = created.json()["detalle_mensual"]
            assert len(detail["calendario"]) == 14
            assert detail["mes_inicio_fondos"] == 1
            assert detail["aporte_asumido"] is True
            assert "APORTE_PERSONAL_ASUMIDO" in {r["codigo"] for r in detail["rubros"]}
            assert Decimal(detail["total"]) == _values(created.json())["COSTO_TOTAL"]
            paid = sum(Decimal(month["pago"]) for month in detail["calendario"])
            assert paid + Decimal(detail["queda_por_pagar"]) == Decimal(detail["total"])

            stored = await client.get(f"{url}/{created.json()['id']}")
            assert stored.json()["detalle_mensual"] == detail

            export = await client.get(f"/api/v1/companies/{company_id}/exports/simulation")
            assert export.status_code == 200, export.text
            assert export.json()["data"][0]["detalle_mensual"] == detail

            sales = await run("AUMENTO_VENTAS", SALES)
            assert sales.json()["detalle_mensual"] is None

            for code, value in (("aporteAsumidoEmpresa", "0.5"), ("decimosAcumulados", "2")):
                invalid = await run("CONTRATACION_PERSONAL", HIRING | {code: Decimal(value)})
                assert invalid.status_code == 422, invalid.text
                assert code in invalid.text
    finally:
        await _cleanup(db_session, user_id, company_id)


@pytest.mark.asyncio
async def test_hiring_migration_can_be_reverted_when_unused(migrated_database: str) -> None:
    config = alembic_config(migrated_database)
    command.downgrade(config, "0058_collab_notification_dedupe")
    command.upgrade(config, "head")
