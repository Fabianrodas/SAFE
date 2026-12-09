"""Company-owned cash ledger, reconciled calendar forecast, and actual balance."""

from datetime import datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration, _login
from tests.integration.api.test_financial_drafts import _register_company

ECUADOR = ZoneInfo("America/Guayaquil")


@pytest.mark.asyncio
async def test_cash_flow_projects_once_and_keeps_real_balance_until_settlement(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id: UUID | None = None
    other_company_id: str | None = None
    company_id: str | None = None
    obligation_id = uuid4()
    unknown_obligation_id = uuid4()
    today = datetime.now(ECUADOR).date()
    try:
        settings = Settings(
            _env_file=None,
            database_url=migrated_database,
            cookie_secure_override=False,
        )
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            other_user_id, other_email = await create_company_user(db_session)
            other_company_id, _ = await _register_company(db_session, client, other_email)
            csrf = await _login(client, email)
            foreign_company = await client.get(
                f"/api/v1/companies/{other_company_id}/cash-flow",
                params={"fecha_corte": today.isoformat()},
            )
            assert foreign_company.status_code == 404
            company_uuid = UUID(company_id)
            for obligation, code, status, amount, trace, due in (
                (
                    obligation_id,
                    "CASH_TAX_ESTIMATED",
                    "ESTIMADO",
                    Decimal("200.00"),
                    '{"source":"test","certainty":"ESTIMADO"}',
                    today + timedelta(days=7),
                ),
                (
                    unknown_obligation_id,
                    "CASH_TAX_UNKNOWN",
                    "SIN_DATOS_PARA_ESTIMAR",
                    None,
                    None,
                    today + timedelta(days=9),
                ),
            ):
                obligation_code_id = await db_session.scalar(
                    text(
                        "INSERT INTO public.obligacion "
                        "(obligacion_id,codigo,nombre,categoria,periodicidad,"
                        "permite_monto_estimado) "
                        "VALUES (:id,:code,:name,'TRIBUTARIA','MENSUAL',true) "
                        "RETURNING obligacion_id"
                    ),
                    {"id": obligation, "code": code, "name": code.replace("_", " ")},
                )
                assert obligation_code_id is not None
                await db_session.execute(
                    text(
                        "INSERT INTO public.obligacion_empresa "
                        "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,periodicidad_aplicada,"
                        "fecha_limite,estado_calculo,monto_estimado,estado_monto,traza_monto,"
                        "estado) "
                        "VALUES (:id,:company,:obligation,:period,:period_end,'MENSUAL',:due,"
                        "'LEGACY_SIN_VERSION',"
                        ":amount,:status,CAST(:trace AS jsonb),'PROXIMA')"
                    ),
                    {
                        "id": obligation,
                        "company": company_uuid,
                        "obligation": obligation,
                        "period": today.replace(day=1),
                        "period_end": today + timedelta(days=30),
                        "due": due,
                        "amount": amount,
                        "status": status,
                        "trace": trace,
                    },
                )
            await db_session.commit()

            no_csrf = await client.put(
                f"/api/v1/companies/{company_id}/cash-flow/opening-balance",
                json={"monto": "1000.00", "fecha_corte": today.isoformat()},
            )
            assert no_csrf.status_code == 403
            opened = await client.put(
                f"/api/v1/companies/{company_id}/cash-flow/opening-balance",
                json={
                    "monto": "1000.00",
                    "fecha_corte": (today - timedelta(days=1)).isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert opened.status_code == 200, opened.text
            stale_opening = await client.put(
                f"/api/v1/companies/{company_id}/cash-flow/opening-balance",
                json={
                    "monto": "1050.00",
                    "fecha_corte": (today - timedelta(days=1)).isoformat(),
                    "revision": 99,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert stale_opening.status_code == 409

            income = await client.post(
                f"/api/v1/companies/{company_id}/cash-flow/movements",
                json={
                    "tipo": "COBRO",
                    "concepto": "Factura por cobrar",
                    "monto": "500.00",
                    "fecha_prevista": (today + timedelta(days=5)).isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            supplier = await client.post(
                f"/api/v1/companies/{company_id}/cash-flow/movements",
                json={
                    "tipo": "PAGO",
                    "concepto": "Proveedor",
                    "monto": "400.00",
                    "fecha_prevista": (today + timedelta(days=6)).isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert income.status_code == supplier.status_code == 201

            before = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow",
                params={"fecha_corte": today.isoformat()},
            )
            assert before.status_code == 200, before.text
            before_json = before.json()
            assert Decimal(before_json["saldo_inicial"]["monto"]) == Decimal("1000.00")
            assert Decimal(before_json["saldo_real"]) == Decimal("1000.00")
            assert Decimal(before_json["saldo_proyectado_30_dias"]) == Decimal("900.00")
            assert len(before_json["proyeccion"]) == 31
            assert len(before_json["movimientos"]) == 3
            assert [item["codigo"] for item in before_json["obligaciones_sin_monto"]] == [
                "CASH_TAX_UNKNOWN"
            ]

            linked_tax = await client.post(
                f"/api/v1/companies/{company_id}/cash-flow/movements",
                json={
                    "tipo": "PAGO",
                    "concepto": "Impuesto",
                    "monto": "200.00",
                    "fecha_prevista": (today + timedelta(days=7)).isoformat(),
                    "obligacion_empresa_id": str(obligation_id),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert linked_tax.status_code == 201, linked_tax.text
            linked = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow",
                params={"fecha_corte": today.isoformat()},
            )
            assert Decimal(linked.json()["saldo_proyectado_30_dias"]) == Decimal("900.00")
            assert (
                sum(
                    row["obligacion"]["codigo"] == "CASH_TAX_ESTIMATED"
                    for row in linked.json()["movimientos"]
                    if row["obligacion"] is not None
                )
                == 1
            )

            excess = await client.post(
                f"/api/v1/companies/{company_id}/cash-flow/movements/"
                f"{income.json()['movimiento_id']}/settlements",
                json={"monto": "500.01", "fecha_efectiva": today.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            assert excess.status_code == 422

            settled = await client.post(
                f"/api/v1/companies/{company_id}/cash-flow/movements/"
                f"{income.json()['movimiento_id']}/settlements",
                json={"monto": "100.00", "fecha_efectiva": today.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            assert settled.status_code == 201, settled.text
            settlement_id = settled.json()["ejecucion_id"]
            partial = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow",
                params={"fecha_corte": today.isoformat()},
            )
            assert Decimal(partial.json()["saldo_real"]) == Decimal("1100.00")

            correction = await client.patch(
                f"/api/v1/companies/{company_id}/cash-flow/movements/"
                f"{supplier.json()['movimiento_id']}",
                json={
                    "tipo": "PAGO",
                    "concepto": "Proveedor corregido",
                    "monto": "400.00",
                    "fecha_prevista": (today + timedelta(days=8)).isoformat(),
                    "revision": 1,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert correction.status_code == 200, correction.text

            overdue = await client.post(
                f"/api/v1/companies/{company_id}/cash-flow/movements",
                json={
                    "tipo": "COBRO",
                    "concepto": "Cobro atrasado",
                    "monto": "50.00",
                    "fecha_prevista": (today - timedelta(days=1)).isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert overdue.status_code == 201
            overdue_view = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow",
                params={"fecha_corte": today.isoformat()},
            )
            overdue_item = next(
                item
                for item in overdue_view.json()["movimientos"]
                if item["movimiento_id"] == overdue.json()["movimiento_id"]
            )
            assert overdue_item["estado"] == "VENCIDO"
            assert Decimal(overdue_view.json()["saldo_proyectado_30_dias"]) == Decimal("900.00")

            rescheduled = await client.patch(
                f"/api/v1/companies/{company_id}/cash-flow/movements/"
                f"{overdue.json()['movimiento_id']}",
                json={
                    "tipo": "COBRO",
                    "concepto": "Cobro atrasado",
                    "monto": "50.00",
                    "fecha_prevista": (today + timedelta(days=10)).isoformat(),
                    "revision": 1,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert rescheduled.status_code == 200, rescheduled.text
            after = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow",
                params={"fecha_corte": today.isoformat()},
            )
            movement_by_id = {item["movimiento_id"]: item for item in after.json()["movimientos"]}
            corrected_supplier = movement_by_id[supplier.json()["movimiento_id"]]
            assert len(corrected_supplier["historial"]) == 2
            assert Decimal(after.json()["saldo_real"]) == Decimal("1100.00")
            assert Decimal(after.json()["saldo_proyectado_30_dias"]) == Decimal("950.00")

            reversal_url = (
                f"/api/v1/companies/{company_id}/cash-flow/movements/"
                f"{income.json()['movimiento_id']}/settlements/{settlement_id}/reverse"
            )
            backdated = await client.post(
                reversal_url,
                json={"fecha_efectiva": (today - timedelta(days=365)).isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            assert backdated.status_code == 422, backdated.text
            assert backdated.json()["error"]["code"] == "CASH_REVERSAL_BEFORE_SETTLEMENT"
            reversed_settlement = await client.post(
                reversal_url,
                json={"fecha_efectiva": today.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            assert reversed_settlement.status_code == 201, reversed_settlement.text
            reversed_flow = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow",
                params={"fecha_corte": today.isoformat()},
            )
            reversed_income = next(
                item
                for item in reversed_flow.json()["movimientos"]
                if item["movimiento_id"] == income.json()["movimiento_id"]
            )
            assert Decimal(reversed_flow.json()["saldo_real"]) == Decimal("1000.00")
            assert Decimal(reversed_income["monto_pendiente"]) == Decimal("500.00")
            assert [event["tipo_evento"] for event in reversed_income["ejecuciones"]] == [
                "EJECUCION",
                "REVERSO",
            ]

            change_direction = await client.patch(
                f"/api/v1/companies/{company_id}/cash-flow/movements/"
                f"{income.json()['movimiento_id']}",
                json={
                    "tipo": "PAGO",
                    "concepto": reversed_income["concepto"],
                    "monto": reversed_income["monto"],
                    "fecha_prevista": reversed_income["fecha_prevista"],
                    "revision": reversed_income["revision"],
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert change_direction.status_code == 409, change_direction.text
            assert change_direction.json()["error"]["code"] == "CASH_MOVEMENT_HAS_SETTLEMENTS"

            cancellable = await client.post(
                f"/api/v1/companies/{company_id}/cash-flow/movements",
                json={
                    "tipo": "PAGO",
                    "concepto": "Pago que se cancela",
                    "monto": "25.00",
                    "fecha_prevista": (today + timedelta(days=20)).isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert cancellable.status_code == 201
            cancelled = await client.patch(
                f"/api/v1/companies/{company_id}/cash-flow/movements/"
                f"{cancellable.json()['movimiento_id']}/cancel",
                json={"revision": 1},
                headers={"X-CSRF-Token": csrf},
            )
            assert cancelled.status_code == 200
            cancelled_rows = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow",
                params={"fecha_corte": today.isoformat(), "estado": "CANCELADO"},
            )
            assert [item["estado"] for item in cancelled_rows.json()["movimientos"]] == [
                "CANCELADO"
            ]

            exported = await client.get(
                f"/api/v1/companies/{company_id}/cash-flow/export.csv",
                params={
                    "fecha_corte": today.isoformat(),
                    "fecha_desde": today.isoformat(),
                    "fecha_hasta": (today + timedelta(days=30)).isoformat(),
                },
            )
            assert exported.status_code == 200
            assert "text/csv" in exported.headers["content-type"]
            assert "Fecha de corte" in exported.text
            assert "Origen" in exported.text
    finally:
        await db_session.rollback()
        if company_id is not None:
            await db_session.execute(
                text(
                    "ALTER TABLE public.ejecucion_movimiento_caja "
                    "DISABLE TRIGGER trg_ejecucion_movimiento_caja_no_mutation"
                )
            )
            try:
                await db_session.execute(
                    text(
                        "DELETE FROM public.ejecucion_movimiento_caja execution "
                        "USING public.movimiento_caja movement "
                        "WHERE execution.movimiento_id=movement.movimiento_id "
                        "AND movement.empresa_id=:company_id"
                    ),
                    {"company_id": company_id},
                )
            finally:
                await db_session.execute(
                    text(
                        "ALTER TABLE public.ejecucion_movimiento_caja "
                        "ENABLE TRIGGER trg_ejecucion_movimiento_caja_no_mutation"
                    )
                )
        await _cleanup_registration(db_session, user_id, company_id)
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=ANY(:ids)"),
            {"ids": [obligation_id, unknown_obligation_id]},
        )
        await db_session.commit()
        if other_user_id is not None:
            await _cleanup_registration(db_session, other_user_id, other_company_id)
