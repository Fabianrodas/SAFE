"""Server-side scenario execution is bounded, persisted and immutable."""

import asyncio
from hashlib import sha256
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import (
    _cleanup_registration,
)
from tests.integration.api.test_financial_drafts import _register_company


async def _seed_scenario(
    session: AsyncSession, *, formula: str, with_divisor: bool = False
) -> tuple[UUID, list[UUID], UUID]:
    scenario_id = uuid4()
    variable_ids = [uuid4() for _ in range(2 if with_divisor else 1)]
    result_id = uuid4()
    await session.execute(
        text(
            "INSERT INTO public.escenario_simulacion "
            "(escenario_id,codigo,nombre,categoria,descripcion,activo) "
            "VALUES (:id,'TEST_SCENARIO','Test scenario','FINANCIERO','Test',true)"
        ),
        {"id": scenario_id},
    )
    variables = [(variable_ids[0], "AMOUNT", "Amount", 1, 100)]
    if with_divisor:
        variables.append((variable_ids[1], "DIVISOR", "Divisor", 0, 100))
    for variable_id, code, name, minimum, maximum in variables:
        await session.execute(
            text(
                "INSERT INTO public.variable_escenario "
                "(variable_escenario_id,escenario_id,codigo,nombre,tipo_dato,unidad,"
                "valor_minimo,valor_maximo,obligatoria,orden_visualizacion,activo) "
                "VALUES (:id,:scenario,:code,:name,'MONEDA','USD',:minimum,:maximum,true,1,true)"
            ),
            {
                "id": variable_id,
                "scenario": scenario_id,
                "code": code,
                "name": name,
                "minimum": minimum,
                "maximum": maximum,
            },
        )
    await session.execute(
        text(
            "INSERT INTO public.resultado_escenario "
            "(resultado_escenario_id,escenario_id,codigo,nombre,formula,formula_validada,"
            "tipo_resultado,unidad,activo) "
            "VALUES (:id,:scenario,'TOTAL','Total',:formula,true,'MONEDA','USD',true)"
        ),
        {"id": result_id, "scenario": scenario_id, "formula": formula},
    )
    await session.commit()
    return scenario_id, variable_ids, result_id


async def _cleanup_simulation_data(
    session: AsyncSession,
    user_id: UUID,
    company_id: str | None,
    scenario_ids: list[UUID],
    simulation_ids: list[UUID],
) -> None:
    for table in ("entrada_simulacion", "resultado_simulacion", "simulacion"):
        await session.execute(text(f"ALTER TABLE public.{table} DISABLE TRIGGER USER"))
    try:
        if simulation_ids:
            await session.execute(
                text("DELETE FROM public.resultado_simulacion WHERE simulacion_id=ANY(:ids)"),
                {"ids": simulation_ids},
            )
            await session.execute(
                text("DELETE FROM public.entrada_simulacion WHERE simulacion_id=ANY(:ids)"),
                {"ids": simulation_ids},
            )
            await session.execute(
                text("DELETE FROM public.simulacion WHERE simulacion_id=ANY(:ids)"),
                {"ids": simulation_ids},
            )
        await session.execute(
            text("DELETE FROM public.variable_escenario WHERE escenario_id=ANY(:ids)"),
            {"ids": scenario_ids},
        )
        await session.execute(
            text("DELETE FROM public.resultado_escenario WHERE escenario_id=ANY(:ids)"),
            {"ids": scenario_ids},
        )
        await session.execute(
            text("DELETE FROM public.escenario_simulacion WHERE escenario_id=ANY(:ids)"),
            {"ids": scenario_ids},
        )
    finally:
        for table in ("entrada_simulacion", "resultado_simulacion", "simulacion"):
            await session.execute(text(f"ALTER TABLE public.{table} ENABLE TRIGGER USER"))
    await session.execute(
        text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
    )
    if company_id is not None:
        await _cleanup_registration(session, user_id, company_id)
    else:
        await session.commit()


async def test_execution_persists_provenance_and_serializes_monthly_quota(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    scenario_id, _, result_id = await _seed_scenario(db_session, formula="AMOUNT * 2")
    await db_session.execute(
        text(
            "UPDATE public.plan_limite l SET valor_limite=1 FROM public.suscripcion s "
            "JOIN public.plan p USING(plan_id) WHERE s.usuario_id=:user_id "
            "AND p.codigo='CORPORATIVO' AND l.plan_id=p.plan_id "
            "AND l.tipo_limite='SIMULACIONES_MENSUALES'"
        ),
        {"user_id": user_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    simulation_ids: list[UUID] = []
    try:
        async with api_client(settings) as client:
            anonymous = await client.post(
                f"/api/v1/companies/{uuid4()}/simulations",
                json={"scenario_id": str(scenario_id), "inputs": {"AMOUNT": 10}},
            )
            assert anonymous.status_code == 401
            company_id, csrf = await _register_company(db_session, client, email)
            payload = {
                "scenario_id": str(scenario_id),
                "inputs": {"AMOUNT": 10},
            }
            extra_field = await client.post(
                f"/api/v1/companies/{company_id}/simulations",
                json={**payload, "nivel_riesgo": "ALTO"},
                headers={"X-CSRF-Token": csrf},
            )
            string_number = await client.post(
                f"/api/v1/companies/{company_id}/simulations",
                json={"scenario_id": str(scenario_id), "inputs": {"AMOUNT": "10"}},
                headers={"X-CSRF-Token": csrf},
            )
            missing_csrf = await client.post(
                f"/api/v1/companies/{company_id}/simulations", json=payload
            )
            foreign_company = await client.get(f"/api/v1/companies/{uuid4()}/simulations/{uuid4()}")
            assert extra_field.status_code == 422
            assert string_number.status_code == 422
            assert missing_csrf.status_code == 403
            assert foreign_company.status_code == 404
            responses = await asyncio.gather(
                *(
                    client.post(
                        f"/api/v1/companies/{company_id}/simulations",
                        json=payload,
                        headers={"X-CSRF-Token": csrf},
                    )
                    for _ in range(2)
                )
            )
            created = next(
                (response for response in responses if response.status_code == 201), None
            )
            limited = next(
                (response for response in responses if response.status_code == 409), None
            )
            assert created is not None, [response.text for response in responses]
            assert limited is not None, [response.text for response in responses]
            assert limited.json()["error"]["code"] == "PLAN_LIMIT_REACHED"
            simulation_id = UUID(created.json()["id"])
            simulation_ids.append(simulation_id)
            await db_session.execute(
                text(
                    "UPDATE public.variable_escenario SET nombre='Changed amount' "
                    "WHERE escenario_id=:id"
                ),
                {"id": scenario_id},
            )
            await db_session.execute(
                text(
                    "UPDATE public.resultado_escenario SET formula='AMOUNT * 5' "
                    "WHERE resultado_escenario_id=:id"
                ),
                {"id": result_id},
            )
            await db_session.execute(
                text("UPDATE public.escenario_simulacion SET activo=false WHERE escenario_id=:id"),
                {"id": scenario_id},
            )
            await db_session.commit()
            detail = await client.get(f"/api/v1/companies/{company_id}/simulations/{simulation_id}")
        assert created.status_code == 201, created.text
        assert created.json()["results"][0]["value"] == "20.0000"
        assert created.json()["baseline_comparison_status"] == "NOT_CONFIGURED"
        assert created.json()["baseline_comparison"] is None
        assert "no sustituye" in created.json()["disclaimer"].lower()
        assert detail.status_code == 200, detail.text
        assert detail.json()["inputs"][0]["nombre"] == "Amount"
        assert detail.json()["results"][0]["formula_sha256"] == sha256(b"AMOUNT * 2").hexdigest()
        assert detail.json()["results"][0]["value"] == "20.0000"
        assert "formula" not in detail.json()["results"][0]
    finally:
        previous = await db_session.scalar(
            text(
                "SELECT valor_limite FROM public.plan_limite l JOIN public.plan p USING(plan_id) "
                "WHERE p.codigo='CORPORATIVO' AND l.tipo_limite='SIMULACIONES_MENSUALES'"
            )
        )
        if previous == 1:
            await db_session.execute(
                text(
                    "UPDATE public.plan_limite l SET valor_limite=999 FROM public.plan p "
                    "WHERE l.plan_id=p.plan_id AND p.codigo='CORPORATIVO' "
                    "AND l.tipo_limite='SIMULACIONES_MENSUALES'"
                )
            )
            await db_session.commit()
        await db_session.execute(
            text("UPDATE public.escenario_simulacion SET activo=true WHERE escenario_id=:id"),
            {"id": scenario_id},
        )
        await db_session.commit()
        await _cleanup_simulation_data(
            db_session, user_id, company_id, [scenario_id], simulation_ids
        )


async def test_invalid_inputs_and_formula_failures_leave_no_partial_simulation(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    scenario_id, _, result_id = await _seed_scenario(
        db_session, formula="AMOUNT / DIVISOR", with_divisor=True
    )
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            base_url = f"/api/v1/companies/{company_id}/simulations"
            out_of_bounds = await client.post(
                base_url,
                json={"scenario_id": str(scenario_id), "inputs": {"AMOUNT": 101, "DIVISOR": 1}},
                headers={"X-CSRF-Token": csrf},
            )
            division_by_zero = await client.post(
                base_url,
                json={"scenario_id": str(scenario_id), "inputs": {"AMOUNT": 10, "DIVISOR": 0}},
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text(
                    "UPDATE public.resultado_escenario SET formula='__import__(1)' "
                    "WHERE resultado_escenario_id=:id"
                ),
                {"id": result_id},
            )
            await db_session.commit()
            unsafe_formula = await client.post(
                base_url,
                json={"scenario_id": str(scenario_id), "inputs": {"AMOUNT": 10, "DIVISOR": 2}},
                headers={"X-CSRF-Token": csrf},
            )
        assert out_of_bounds.status_code == 422
        assert out_of_bounds.json()["error"]["code"] == "SIMULATION_INPUT_INVALID"
        assert division_by_zero.status_code == 422
        assert division_by_zero.json()["error"]["code"] == "SIMULATION_FORMULA_INVALID"
        assert unsafe_formula.status_code == 422
        assert unsafe_formula.json()["error"]["code"] == "SIMULATION_FORMULA_INVALID"
        assert await db_session.scalar(text("SELECT count(*) FROM public.simulacion")) == 0
        assert await db_session.scalar(text("SELECT count(*) FROM public.entrada_simulacion")) == 0
        assert (
            await db_session.scalar(text("SELECT count(*) FROM public.resultado_simulacion")) == 0
        )
    finally:
        await _cleanup_simulation_data(db_session, user_id, company_id, [scenario_id], [])
