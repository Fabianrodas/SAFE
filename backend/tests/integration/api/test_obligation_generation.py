"""Idempotent generation and user-declared obligation completion contract."""

import asyncio
import json
from datetime import date
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.obligations.calendar import (
    compute_obligation_deadline,
    normalize_holiday_location_key,
)
from app.modules.obligations.rules import ninth_digit
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration, _login
from tests.integration.api.test_financial_confirmation import (
    _active_close_values,
    _cleanup_confirmed,
    _confirm,
    _save_draft,
    _use_services_cluster,
)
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
    holiday_parameter_id = uuid4()
    code = f"TEST_{uuid4().hex[:16]}"
    try:
        async with api_client(settings) as client:
            company_id, _csrf = await _register_company(db_session, client, email)
            other_company_id, _ = await _register_company(db_session, client, other_email)
            csrf = await _login(client, email)
            company_profile = (
                (
                    await db_session.execute(
                        text(
                            "SELECT ruc,provincia,ciudad FROM public.empresa "
                            "WHERE empresa_id=:company"
                        ),
                        {"company": UUID(company_id)},
                    )
                )
                .mappings()
                .one()
            )
            ruc = company_profile["ruc"]
            local_key = normalize_holiday_location_key(
                company_profile["provincia"], company_profile["ciudad"]
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion (obligacion_id,codigo,nombre,categoria,"
                    "periodicidad,usa_noveno_digito,permite_monto_estimado) "
                    "VALUES (:id,:code,'Regla mensual','TRIBUTARIA','MENSUAL',true,true)"
                ),
                {"id": obligation_id, "code": code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.regla_obligacion (regla_obligacion_id,obligacion_id,nombre,"
                    "noveno_digito_desde,noveno_digito_hasta,formula_fecha,formula_fecha_validada,"
                    "formula_monto,formula_monto_validada,prioridad,vigente_desde) "
                    "VALUES (:id,:obligation,'Fecha mensual',0,9,"
                    "'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)',true,"
                    "'INGRESOS_OPERACIONALES * ${TASA_IVA}',false,10,'2026-01-01')"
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
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo (parametro_normativo_id,codigo,nombre,"
                    "categoria,tipo_valor,valor,fuente,vigente_desde,vigente_hasta,activo) "
                    "VALUES (:id,'CALENDARIO_FERIADOS_EC','Calendario de prueba',"
                    "'TRIBUTARIO','TABLA',CAST(:value AS jsonb),"
                    "'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
                    "'2026-01-01','2027-12-31',true)"
                ),
                {
                    "id": holiday_parameter_id,
                    "value": json.dumps(
                        {
                            "version": "integration-test-2026-2027",
                            "desde": "2026-01-01",
                            "hasta": "2027-12-31",
                            "feriados_nacionales": [],
                            "feriados_locales": {local_key: []},
                            "localidades_cubiertas": [local_key],
                        }
                    ),
                },
            )
            await db_session.commit()
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion_empresa "
                    "(empresa_id,obligacion_id,regla_obligacion_id,periodo,periodo_hasta,"
                    "periodicidad_aplicada,fecha_limite,estado_calculo) VALUES "
                    "(:company,:obligation,:rule,'2026-08-01','2026-08-31','MENSUAL',"
                    "'2026-09-18','LEGACY_SIN_VERSION')"
                ),
                {
                    "company": UUID(company_id),
                    "obligation": obligation_id,
                    "rule": rule_id,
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
                params={
                    "fecha_limite_desde": "2026-09-01",
                    "fecha_limite_hasta": "2026-11-30",
                    "as_of": "2026-08-13",
                },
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
        assert first.json()["created_count"] + concurrent.json()["created_count"] == 1
        assert first.json()["recalculated_count"] + concurrent.json()["recalculated_count"] == 1
        assert first.json()["existing_count"] + concurrent.json()["existing_count"] == 2
        assert any(
            item["codigo"] == "IVA_MENSUAL" and item["reason"] == "NO_RULE_CONFIGURED"
            for item in first.json()["skipped"]
        )
        assert repeated.status_code == 200, repeated.text
        assert repeated.json()["created_count"] == 0
        assert repeated.json()["recalculated_count"] == 0
        assert repeated.json()["existing_count"] == 2
        assert listing.status_code == 200, listing.text
        assert len([item for item in listing.json()["items"] if item["codigo"] == code]) == 2
        assert {
            item["fecha_limite"] for item in listing.json()["items"] if item["codigo"] == code
        } == {
            compute_obligation_deadline(
                period_start=period,
                periodicity="MENSUAL",
                formula="FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
                ninth_digit=ninth_digit(ruc),
                day_table={
                    str(digit): day
                    for digit, day in enumerate((28, 10, 12, 14, 16, 18, 20, 22, 24, 26))
                },
                holiday_calendar={
                    "version": "integration-test-2026-2027",
                    "desde": "2026-01-01",
                    "hasta": "2027-12-31",
                    "feriados_nacionales": [],
                    "feriados_locales": {local_key: []},
                    "localidades_cubiertas": [local_key],
                },
                province=company_profile["provincia"],
                city=company_profile["ciudad"],
            ).due_date.isoformat()
            for period in (date(2026, 8, 1), date(2026, 9, 1))
        }
        assert {
            item["estado_monto"] for item in listing.json()["items"] if item["codigo"] == code
        } == {"PENDIENTE_REVISION"}
        assert all(
            item["monto_estimado"] is None
            for item in listing.json()["items"]
            if item["codigo"] == code
        )
        generated_rows = [item for item in listing.json()["items"] if item["codigo"] == code]
        assert all(item["estado_calculo"] == "CALCULADA" for item in generated_rows)
        assert all(
            item["version_feriados"] == "integration-test-2026-2027" for item in generated_rows
        )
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
        await db_session.execute(
            text(
                "INSERT INTO public.obligacion_empresa "
                "(empresa_id,obligacion_id,periodo,periodo_hasta,periodicidad_aplicada,"
                "fecha_limite,estado_calculo) VALUES "
                "(:company,:obligation,'2026-07-01','2026-07-31','MENSUAL',"
                "'2026-08-10','LEGACY_SIN_VERSION'),"
                "(:company,:obligation,'2026-07-01','2026-12-31','SEMESTRAL',"
                "'2027-01-20','LEGACY_SIN_VERSION')"
            ),
            {"company": UUID(company_id), "obligation": obligation_id},
        )
        cycle_rows = (
            await db_session.execute(
                text(
                    "SELECT periodicidad_aplicada,periodo_hasta FROM public.obligacion_empresa "
                    "WHERE empresa_id=:company AND obligacion_id=:obligation "
                    "AND periodo='2026-07-01' ORDER BY periodicidad_aplicada"
                ),
                {"company": UUID(company_id), "obligation": obligation_id},
            )
        ).all()
        assert cycle_rows == [
            ("MENSUAL", date(2026, 7, 31)),
            ("SEMESTRAL", date(2026, 12, 31)),
        ]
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
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": holiday_parameter_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
            {"id": obligation_id},
        )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)


async def test_generation_persists_a_reviewed_amount_with_api_trace(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    obligation_id, rule_id, norm_id, rate_id, day_parameter_id, holiday_id = (
        uuid4() for _ in range(6)
    )
    code = f"ESTIMATE_{uuid4().hex[:12]}"
    rate_code = f"ESTIMATE_RATE_{uuid4().hex[:8].upper()}"
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            profile = (
                (
                    await db_session.execute(
                        text(
                            "SELECT ruc,provincia,ciudad FROM public.empresa WHERE empresa_id=:id"
                        ),
                        {"id": UUID(company_id)},
                    )
                )
                .mappings()
                .one()
            )
            local_key = normalize_holiday_location_key(profile["provincia"], profile["ciudad"])
            await db_session.execute(
                text(
                    "INSERT INTO public.norma_legal "
                    "(norma_legal_id,nombre,tipo,institucion,url_fuente,fecha_publicacion,"
                    "fecha_vigencia,estado) VALUES (:id,'Norma de integración','RESOLUCION','SRI',"
                    "'https://www.sri.gob.ec/normativa-integracion','2026-01-01','2026-01-01','VIGENTE')"
                ),
                {"id": norm_id},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion (obligacion_id,codigo,nombre,categoria,"
                    "periodicidad,usa_noveno_digito,permite_monto_estimado) VALUES "
                    "(:id,:code,'Obligación estimada','TRIBUTARIA','MENSUAL',true,true)"
                ),
                {"id": obligation_id, "code": code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.regla_obligacion (regla_obligacion_id,obligacion_id,"
                    "norma_legal_id,nombre,noveno_digito_desde,noveno_digito_hasta,formula_fecha,"
                    "formula_fecha_validada,formula_monto,formula_monto_validada,prioridad,"
                    "vigente_desde,estado_publicacion,revision_aprobada,revisada_por,revisada_en,"
                    "publicada_por,publicada_en,motivo_publicacion) VALUES (:id,:obligation,:norm,"
                    "'Regla de cálculo aprobada',0,9,"
                    "'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)',true,"
                    ":amount_formula,true,10,'2026-01-01',"
                    "'PUBLICADA',true,:reviewer,now(),:publisher,now(),"
                    "'Aprobación de regla para prueba de integración')"
                ),
                {
                    "id": rule_id,
                    "obligation": obligation_id,
                    "norm": norm_id,
                    "amount_formula": f"INGRESOS_OPERACIONALES * ${{{rate_code}}}",
                    "reviewer": user_id,
                    "publisher": user_id,
                },
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo (parametro_normativo_id,norma_legal_id,"
                    "codigo,nombre,categoria,tipo_valor,valor,unidad,fuente,vigente_desde,activo) "
                    "VALUES (:id,:norm,:code,'Tasa integrada','TRIBUTARIO','PORCENTAJE',"
                    "'0.15'::jsonb,'fracción','https://www.sri.gob.ec/tasa-integracion',"
                    "'2026-01-01',true)"
                ),
                {"id": rate_id, "norm": norm_id, "code": rate_code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo "
                    "(parametro_normativo_id,codigo,nombre,categoria,tipo_valor,valor,fuente,"
                    "vigente_desde,vigente_hasta,activo) VALUES (:id,'DIA_VENCIMIENTO_RUC',"
                    "'Día por noveno dígito','TRIBUTARIO','TABLA',CAST(:value AS jsonb),"
                    "'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
                    "'2026-01-01','2027-12-31',true)"
                ),
                {
                    "id": day_parameter_id,
                    "value": json.dumps(
                        {
                            str(digit): day
                            for digit, day in enumerate((28, 10, 12, 14, 16, 18, 20, 22, 24, 26))
                        }
                    ),
                },
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo "
                    "(parametro_normativo_id,codigo,nombre,categoria,tipo_valor,valor,fuente,"
                    "vigente_desde,vigente_hasta,activo) VALUES (:id,'CALENDARIO_FERIADOS_EC',"
                    "'Calendario integrado','TRIBUTARIO','TABLA',CAST(:value AS jsonb),"
                    "'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
                    "'2026-01-01','2027-12-31',true)"
                ),
                {
                    "id": holiday_id,
                    "value": json.dumps(
                        {
                            "version": "integration-trace-2026-2027",
                            "desde": "2026-01-01",
                            "hasta": "2027-12-31",
                            "feriados_nacionales": [],
                            "feriados_locales": {local_key: []},
                            "localidades_cubiertas": [local_key],
                        }
                    ),
                },
            )
            await db_session.commit()

            for period, revenue in (("2026-08-01", "1000.00"), ("2026-09-01", "2000.00")):
                draft = await _save_draft(
                    client,
                    company_id,
                    csrf,
                    _active_close_values({"INGRESOS_OPERACIONALES": revenue}),
                    period,
                )
                assert draft.status_code == 200, draft.text
                confirmed = await _confirm(client, company_id, draft.json()["id"], csrf)
                assert confirmed.status_code == 200, confirmed.text

            generated = await client.post(
                f"/api/v1/companies/{company_id}/obligations/generate",
                json={"periodo_desde": "2026-08-01", "periodo_hasta": "2026-09-01"},
                headers={"X-CSRF-Token": csrf},
            )
            listing = await client.get(
                f"/api/v1/companies/{company_id}/obligations",
                params={
                    "fecha_limite_desde": "2026-09-01",
                    "fecha_limite_hasta": "2026-10-31",
                    "as_of": "2026-08-13",
                },
            )

        assert generated.status_code == 200, generated.text
        rows = [item for item in listing.json()["items"] if item["codigo"] == code]
        assert len(rows) == 2
        first = next(item for item in rows if item["periodo"] == "2026-08-01")
        second = next(item for item in rows if item["periodo"] == "2026-09-01")
        assert first["estado_monto"] == second["estado_monto"] == "ESTIMADO"
        assert first["monto_estimado"] == "150.00"
        assert second["monto_estimado"] == "300.00"
        assert first["base_calculo"] == "1000.00"
        assert first["traza_monto"]["regla"]["revision"] == str(rule_id)
        assert first["traza_monto"]["fuente_normativa"]["nombre"] == "Norma de integración"
        assert first["traza_monto"]["datos_financieros"][0]["nombre"] == "Ingresos operacionales"
        assert first["traza_monto"]["parametros"][0]["nombre"] == "Tasa integrada"
    finally:
        if company_id is not None:
            await db_session.execute(
                text("DELETE FROM public.obligacion_empresa WHERE empresa_id=:company"),
                {"company": UUID(company_id)},
            )
            await _cleanup_confirmed(db_session, company_id)
        await db_session.execute(
            text("DELETE FROM public.regla_obligacion WHERE regla_obligacion_id=:id"),
            {"id": rule_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": rate_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": day_parameter_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
            {"id": holiday_id},
        )
        await db_session.execute(
            text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
            {"id": obligation_id},
        )
        await db_session.execute(
            text("DELETE FROM public.norma_legal WHERE norma_legal_id=:id"),
            {"id": norm_id},
        )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)
