"""D65: escenarios iniciales del simulador y listado del historial.

Las fórmulas cerradas cargadas para el Admin deben dar lo mismo que el cálculo
mes a mes que hacía el frontend; se comprueba contra una reimplementación
iterativa independiente.
"""

from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_drafts import _register_company

SBU = Decimal("460")


def _hiring_reference(i: dict[str, Decimal]) -> dict[str, Decimal]:
    """Cálculo mes a mes equivalente a simularContratacionPersonal del frontend."""
    salary, hires, months = i["salarioMensual"], i["numeroContrataciones"], int(i["mesesSimular"])
    monthly = (
        salary * Decimal("1.1115")
        + salary / 12
        + SBU / 12
        + salary * i["porcentajeFondosReserva"] / 100
        + i["otrosBeneficios"]
    )
    cost = income = Decimal(0)
    for t in range(1, months + 1):
        cost += monthly * hires + (i["costoReclutamiento"] if t == 1 else 0)
        ramp = min(Decimal(t) / i["mesesProductividadPlena"], Decimal(1))
        income += hires * i["ingresoAdicionalEsperado"] * ramp
    return {
        "COSTO_MENSUAL_CONTRATACION": monthly,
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
    "porcentajeFondosReserva": Decimal("8.33"),
    "ingresoAdicionalEsperado": Decimal(1500),
    "mesesProductividadPlena": Decimal(4),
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
            assert Decimal(str(variables["mesesProductividadPlena"]["valor_maximo"])) == 12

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
                    assert abs(values[key] - expected) <= Decimal("0.01"), (
                        code,
                        key,
                        values[key],
                        expected,
                    )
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
            for _ in range(3):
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
            assert body["total"] == 3
            assert [item["id"] for item in body["items"]] == created[::-1][:2]
            assert body["items"][0]["results"] and body["items"][0]["inputs"]
            second = await client.get(
                f"/api/v1/companies/{company_id}/simulations", params={"page": 2, "page_size": 2}
            )
            assert [item["id"] for item in second.json()["items"]] == [created[0]]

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
