"""Idempotent generation and user-declared obligation completion contract."""

import asyncio
import json
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration, _login
from tests.integration.api.test_financial_drafts import _register_company


async def test_generation_is_idempotent_and_completion_is_user_declared(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    other_company_id: str | None = None
    obligation_id = uuid4()
    rule_id = uuid4()
    parameter_id = uuid4()
    code = f"TEST_{uuid4().hex[:16]}"
    try:
        async with api_client(settings) as client:
            company_id, _csrf = await _register_company(db_session, client, email)
            other_company_id, _ = await _register_company(db_session, client, other_email)
            csrf = await _login(client, email)
            ruc = await db_session.scalar(
                text("SELECT ruc FROM public.empresa WHERE empresa_id=:company"),
                {"company": UUID(company_id)},
            )
            due_day = (28, 10, 12, 14, 16, 18, 20, 22, 24, 26)[int(ruc[8])]
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion (obligacion_id,codigo,nombre,categoria,"
                    "periodicidad,usa_noveno_digito) VALUES (:id,:code,'Regla mensual',"
                    "'TRIBUTARIA','MENSUAL',true)"
                ),
                {"id": obligation_id, "code": code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.regla_obligacion (regla_obligacion_id,obligacion_id,nombre,"
                    "noveno_digito_desde,noveno_digito_hasta,formula_fecha,formula_fecha_validada,"
                    "prioridad,vigente_desde) VALUES (:id,:obligation,'Fecha mensual',0,9,"
                    "'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)',true,10,'2026-01-01')"
                ),
                {"id": rule_id, "obligation": obligation_id},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo (parametro_normativo_id,codigo,nombre,"
                    "categoria,tipo_valor,valor,vigente_desde,activo) "
                    "VALUES (:id,'DIA_VENCIMIENTO_RUC',"
                    "'Día por noveno dígito','TRIBUTARIO','TABLA',CAST(:value AS jsonb),"
                    "'2026-01-01',true)"
                ),
                {
                    "id": parameter_id,
                    "value": json.dumps(
                        {
                            str(digit): day
                            for digit, day in enumerate((28, 10, 12, 14, 16, 18, 20, 22, 24, 26))
                        }
                    ),
                },
            )
            await db_session.commit()

            request = {
                "periodo_desde": "2026-08-01",
                "periodo_hasta": "2026-09-01",
            }
            invalid_range = await client.post(
                f"/api/v1/companies/{company_id}/obligations/generate",
                json={"periodo_desde": "2026-01-01", "periodo_hasta": "2027-01-01"},
                headers={"X-CSRF-Token": csrf},
            )
            first, concurrent = await asyncio.gather(
                *(
                    client.post(
                        f"/api/v1/companies/{company_id}/obligations/generate",
                        json=request,
                        headers={"X-CSRF-Token": csrf},
                    )
                    for _ in range(2)
                )
            )
            repeated = await client.post(
                f"/api/v1/companies/{company_id}/obligations/generate",
                json=request,
                headers={"X-CSRF-Token": csrf},
            )
            listing = await client.get(
                f"/api/v1/companies/{company_id}/obligations",
                params=request,
            )
            obligation_row = next(
                item for item in listing.json()["items"] if item["codigo"] == code
            )
            completed = await client.patch(
                f"/api/v1/companies/{company_id}/obligations/{obligation_row['id']}/complete",
                json={"notas": "Presentado por usuario"},
                headers={"X-CSRF-Token": csrf},
            )
            foreign = await client.patch(
                f"/api/v1/companies/{other_company_id}/obligations/{obligation_row['id']}/complete",
                json={"notas": "No autorizado"},
                headers={"X-CSRF-Token": csrf},
            )

        assert first.status_code == 200, first.text
        assert concurrent.status_code == 200, concurrent.text
        assert invalid_range.status_code == 422
        assert first.json()["created_count"] + concurrent.json()["created_count"] == 2
        assert first.json()["existing_count"] + concurrent.json()["existing_count"] == 2
        assert any(
            item["codigo"] == "IVA_MENSUAL" and item["reason"] == "NO_RULE_CONFIGURED"
            for item in first.json()["skipped"]
        )
        assert repeated.status_code == 200, repeated.text
        assert repeated.json()["created_count"] == 0
        assert repeated.json()["existing_count"] == 2
        assert listing.status_code == 200, listing.text
        assert len([item for item in listing.json()["items"] if item["codigo"] == code]) == 2
        assert {
            item["fecha_limite"] for item in listing.json()["items"] if item["codigo"] == code
        } == {f"2026-09-{due_day:02d}", f"2026-10-{due_day:02d}"}
        assert completed.status_code == 200, completed.text
        assert completed.json()["estado"] == "CUMPLIDA"
        assert completed.json()["notas"] == "Presentado por usuario"
        assert completed.json()["verificacion_externa"] is False
        assert "no confirma" in completed.json()["mensaje"].lower()
        assert foreign.status_code == 404
        count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.obligacion_empresa "
                "WHERE empresa_id=:company AND obligacion_id=:obligation "
                "AND periodo BETWEEN '2026-08-01' AND '2026-09-01'"
            ),
            {"company": UUID(company_id), "obligation": obligation_id},
        )
        assert count == 2
    finally:
        if company_id is not None:
            await db_session.execute(
                text("DELETE FROM public.obligacion_empresa WHERE empresa_id=:company"),
                {"company": UUID(company_id)},
            )
        await db_session.execute(
            text("DELETE FROM public.regla_obligacion WHERE regla_obligacion_id=:id"),
            {"id": rule_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": parameter_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
            {"id": obligation_id},
        )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)
