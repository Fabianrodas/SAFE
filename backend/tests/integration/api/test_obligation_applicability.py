"""Date and profile aware obligation applicability contract."""

from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_drafts import _register_company


async def test_applicability_requires_owned_company_and_effective_parameter(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    obligation_id = uuid4()
    rule_id = uuid4()
    parameter_id = uuid4()
    code = f"TEST_{uuid4().hex[:16]}"
    try:
        async with api_client(settings) as client:
            unauthenticated = await client.get(
                f"/api/v1/companies/{uuid4()}/obligations/applicability"
            )
            company_id, _csrf = await _register_company(db_session, client, email)
            foreign_company = await client.get(
                f"/api/v1/companies/{uuid4()}/obligations/applicability"
            )
            company = (
                (
                    await db_session.execute(
                        text(
                            "SELECT actividad_economica_id,cluster_id,tipo_contribuyente_id,"
                            "estructura_societaria_id,tamano_empresa::text AS tamano_empresa,"
                            "lleva_contabilidad,declara_impuestos,ruc FROM public.empresa "
                            "WHERE empresa_id=:company"
                        ),
                        {"company": UUID(company_id)},
                    )
                )
                .mappings()
                .one()
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.obligacion "
                    "(obligacion_id,codigo,nombre,categoria,periodicidad) "
                    "VALUES (:id,:code,'Regla de prueba','TRIBUTARIA','MENSUAL')"
                ),
                {"id": obligation_id, "code": code},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.regla_obligacion (regla_obligacion_id,obligacion_id,nombre,"
                    "tipo_contribuyente_id,estructura_societaria_id,actividad_economica_id,cluster_id,"
                    "tamano_empresa,requiere_contabilidad,requiere_declaracion_impuestos,"
                    "noveno_digito_desde,noveno_digito_hasta,formula_fecha,formula_fecha_validada,"
                    "vigente_desde,vigente_hasta) VALUES (:id,:obligation,'Regla matching',"
                    ":taxpayer,:structure,:activity,:cluster,"
                    "CAST(:size AS public.tamano_empresa_enum),"
                    ":accounting,:declares,0,9,'FECHA(${TEST_RATE})',true,'2026-01-01','2026-12-31')"
                ),
                {
                    "id": rule_id,
                    "obligation": obligation_id,
                    "taxpayer": company["tipo_contribuyente_id"],
                    "structure": company["estructura_societaria_id"],
                    "activity": company["actividad_economica_id"],
                    "cluster": company["cluster_id"],
                    "size": company["tamano_empresa"],
                    "accounting": company["lleva_contabilidad"],
                    "declares": company["declara_impuestos"],
                },
            )
            await db_session.commit()

            before_parameter = await client.get(
                f"/api/v1/companies/{company_id}/obligations/applicability",
                params={"as_of": "2026-06-01"},
            )
            await db_session.execute(
                text(
                    "INSERT INTO public.parametro_normativo (parametro_normativo_id,codigo,nombre,"
                    "categoria,tipo_valor,valor,vigente_desde,vigente_hasta,activo) VALUES "
                    "(:id,'TEST_RATE','Test rate','TRIBUTARIO','NUMERO','15'::jsonb,"
                    "'2026-01-01','2026-12-31',true)"
                ),
                {"id": parameter_id},
            )
            await db_session.commit()
            with_parameter = await client.get(
                f"/api/v1/companies/{company_id}/obligations/applicability",
                params={"as_of": "2026-06-01"},
            )
            outside_validity = await client.get(
                f"/api/v1/companies/{company_id}/obligations/applicability",
                params={"as_of": "2027-01-01"},
            )

        assert unauthenticated.status_code == 401
        assert foreign_company.status_code == 404
        assert before_parameter.status_code == 200, before_parameter.text
        before = next(item for item in before_parameter.json()["items"] if item["codigo"] == code)
        assert before["applicability"] == {
            "state": "INDETERMINADA",
            "reason": "MISSING_NORMATIVE_PARAMETER",
            "rule_id": str(rule_id),
        }
        assert with_parameter.status_code == 200, with_parameter.text
        applicable = next(item for item in with_parameter.json()["items"] if item["codigo"] == code)
        assert applicable["applicability"]["state"] == "APLICA"
        assert applicable["applicability"]["rule_id"] == str(rule_id)
        assert outside_validity.status_code == 200
        expired = next(item for item in outside_validity.json()["items"] if item["codigo"] == code)
        assert expired["applicability"]["state"] == "NO_APLICA"
        assert expired["applicability"]["reason"] == "OUTSIDE_VALIDITY"
    finally:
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
