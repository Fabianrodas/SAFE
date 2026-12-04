"""Persistencia autenticada de borradores financieros por empresa y periodo."""

import asyncio
import json
import uuid

from alembic import command
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import alembic_config, api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import (
    _cleanup_registration,
    _login,
    _registration_payload,
)


async def _register_company(session: AsyncSession, client, email: str) -> tuple[str, str]:
    csrf = await _login(client, email)
    response = await client.post(
        "/api/v1/companies",
        json=await _registration_payload(session),
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"], csrf


async def _use_services_cluster(session: AsyncSession, company_id: str) -> None:
    activity = await session.scalar(
        text(
            "SELECT actividad_economica_id FROM public.actividad_economica a "
            "JOIN public.cluster_industria c "
            "ON c.cluster_id=a.cluster_predeterminado_id "
            "WHERE a.activo AND c.codigo='SERVICIOS' ORDER BY a.codigo_ciiu LIMIT 1"
        )
    )
    assert activity is not None
    await session.execute(
        text("UPDATE public.empresa SET actividad_economica_id=:activity WHERE empresa_id=:id"),
        {"activity": activity, "id": company_id},
    )
    await session.commit()


async def _delete_financial_drafts(session: AsyncSession, company_id: str | None) -> None:
    if company_id is None:
        return
    await session.execute(
        text(
            "DELETE FROM public.valor_financiero WHERE registro_financiero_id IN "
            "(SELECT registro_financiero_id FROM public.registro_financiero WHERE empresa_id=:id)"
        ),
        {"id": company_id},
    )
    await session.execute(
        text("DELETE FROM public.registro_financiero WHERE empresa_id=:id"), {"id": company_id}
    )
    await session.commit()


async def test_financial_draft_is_owned_idempotent_and_survives_reload(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            payload = {
                "periodo": "2026-08-01",
                "valores": {"CAPEX": "10.2500", "NUMERO_EMPLEADOS_PERIODO": "3"},
                "observaciones": "Borrador inicial",
            }
            saved = await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
            repeated = await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json={**payload, "valores": {"CAPEX": "25.1250"}},
                headers={"X-CSRF-Token": csrf},
            )
            parallel = await asyncio.gather(
                *(
                    client.put(
                        f"/api/v1/companies/{company_id}/financial-drafts",
                        json={
                            "periodo": "2026-08-01",
                            "valores": {"CAPEX": f"{amount}.1234"},
                        },
                        headers={"X-CSRF-Token": csrf},
                    )
                    for amount in (31, 32)
                )
            )
            listing = await client.get("/api/v1/me/financial-drafts")
            detail = await client.get(
                f"/api/v1/companies/{company_id}/financial-drafts/{saved.json()['id']}"
            )

        assert saved.status_code == 200, saved.text
        assert repeated.status_code == 200, repeated.text
        assert repeated.json()["id"] == saved.json()["id"]
        assert repeated.json()["estado"] == "BORRADOR"
        assert repeated.json()["valores"]["CAPEX"] == "25.1250"
        assert all(response.status_code == 200 for response in parallel)
        assert {response.json()["id"] for response in parallel} == {saved.json()["id"]}
        assert saved.json()["cluster"] == "SERVICIOS"
        assert listing.status_code == 200 and len(listing.json()) == 1
        assert detail.status_code == 200 and detail.json()["id"] == saved.json()["id"]
        count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.registro_financiero "
                "WHERE empresa_id=:company AND periodo='2026-08-01'"
            ),
            {"company": company_id},
        )
        assert count == 1
    finally:
        await _delete_financial_drafts(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_financial_draft_rejects_bad_decimal_and_required_partial_values(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            manufacturing = await db_session.scalar(
                text(
                    "SELECT actividad_economica_id FROM public.actividad_economica a "
                    "JOIN public.cluster_industria c "
                    "ON c.cluster_id=a.cluster_predeterminado_id "
                    "WHERE a.activo AND c.codigo='MANUFACTURA' "
                    "ORDER BY a.codigo_ciiu LIMIT 1"
                )
            )
            assert manufacturing is not None
            await db_session.execute(
                text(
                    "UPDATE public.empresa SET actividad_economica_id=:activity "
                    "WHERE empresa_id=:id"
                ),
                {"activity": manufacturing, "id": company_id},
            )
            await db_session.commit()
            url = f"/api/v1/companies/{company_id}/financial-drafts"
            headers = {"X-CSRF-Token": csrf}
            missing_inventory = await client.put(
                url,
                json={"periodo": "2026-09-01", "valores": {}},
                headers=headers,
            )
            too_precise = await client.put(
                url,
                json={"periodo": "2026-09-01", "valores": {"CAPEX": "1.12345"}},
                headers=headers,
            )
            negative = await client.put(
                url,
                json={"periodo": "2026-09-01", "valores": {"CAPEX": "-1"}},
                headers=headers,
            )
            unknown = await client.put(
                url,
                json={"periodo": "2026-09-01", "valores": {"UTILIDAD_NETA": "100"}},
                headers=headers,
            )
            invalid_period = await client.put(
                url,
                json={"periodo": "2026-09-10", "valores": {}},
                headers=headers,
            )
        assert missing_inventory.status_code == 422
        assert missing_inventory.json()["error"]["code"] == "FINANCIAL_REQUIRED_INPUT_MISSING"
        assert too_precise.status_code == 422
        assert negative.status_code == 422
        assert unknown.status_code == 422
        assert invalid_period.status_code == 422
        persisted = await db_session.scalar(
            text("SELECT count(*) FROM public.registro_financiero WHERE empresa_id=:id"),
            {"id": company_id},
        )
        assert persisted == 0
    finally:
        await _delete_financial_drafts(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_financial_draft_rejects_foreign_company_and_requires_csrf(
    migrated_database: str, db_session: AsyncSession
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    owner_company: str | None = None
    other_company: str | None = None
    try:
        async with api_client(settings) as client:
            owner_company, _ = await _register_company(db_session, client, owner_email)
            other_company, csrf = await _register_company(db_session, client, other_email)
            foreign = await client.put(
                f"/api/v1/companies/{owner_company}/financial-drafts",
                json={"periodo": "2026-08-01", "valores": {}},
                headers={"X-CSRF-Token": csrf},
            )
            missing_csrf = await client.put(
                f"/api/v1/companies/{other_company}/financial-drafts",
                json={"periodo": "2026-08-01", "valores": {}},
            )
            collaborator_role = await db_session.scalar(
                text("SELECT rol_id FROM public.rol WHERE codigo='COLABORADOR'")
            )
            await db_session.execute(
                text("UPDATE public.usuario SET rol_id=:role WHERE usuario_id=:id"),
                {"role": collaborator_role, "id": other_id},
            )
            await db_session.commit()
            wrong_role = await client.put(
                f"/api/v1/companies/{other_company}/financial-drafts",
                json={"periodo": "2026-08-01", "valores": {}},
                headers={"X-CSRF-Token": csrf},
            )
        async with api_client(settings) as anonymous_client:
            anonymous = await anonymous_client.get("/api/v1/me/financial-drafts")
        assert foreign.status_code == 404
        assert foreign.json()["error"]["code"] == "FINANCIAL_DRAFT_NOT_FOUND"
        assert missing_csrf.status_code == 403
        assert wrong_role.status_code == 403
        assert wrong_role.json()["error"]["code"] == "FINANCIAL_DRAFT_FORBIDDEN"
        assert anonymous.status_code == 401
    finally:
        await _delete_financial_drafts(db_session, owner_company)
        await _delete_financial_drafts(db_session, other_company)
        await _cleanup_registration(db_session, owner_id, owner_company)
        await _cleanup_registration(db_session, other_id, other_company)


async def test_financial_draft_payload_forbids_server_owned_fields(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            response = await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json={
                    "periodo": "2026-08-01",
                    "valores": {},
                    "estado": "VIGENTE",
                    "version": 99,
                    "cluster_id_snapshot": str(uuid.uuid4()),
                },
                headers={"X-CSRF-Token": csrf},
            )
        assert response.status_code == 422
    finally:
        await _delete_financial_drafts(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_financial_draft_preserves_partial_typed_values_and_rejects_stale_edits(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    concept_ids: list[str] = []
    cluster_id = await db_session.scalar(
        text("SELECT cluster_id FROM public.cluster_industria WHERE codigo='SERVICIOS'")
    )
    assert cluster_id is not None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            for index, (code, data_type, unit, required, rules) in enumerate(
                (
                    ("TEST_RUBRO_300", "NUMERICO", "USD", False, {"min": 0}),
                    ("TEST_MARGEN", "PORCENTAJE", "%", False, {"min": 0, "max": 100}),
                    ("TEST_NOTA", "TEXTO", None, True, {"max_length": 120}),
                ),
                start=1,
            ):
                concept_id = str(uuid.uuid4())
                concept_ids.append(concept_id)
                await db_session.execute(
                    text(
                        "INSERT INTO public.concepto_financiero "
                        "(concepto_financiero_id,codigo,nombre,bloque,tipo_dato,unidad,"
                        "es_universal,obligatorio,regla_validacion,orden_visualizacion,activo) "
                        "VALUES (:id,:code,:name,'COMPLEMENTARIO',:type,:unit,false,:required,"
                        "CAST(:rules AS jsonb),:order,true)"
                    ),
                    {
                        "id": concept_id,
                        "code": code,
                        "name": code,
                        "type": data_type,
                        "unit": unit,
                        "required": required,
                        "rules": json.dumps(rules),
                        "order": 790 + index,
                    },
                )
                await db_session.execute(
                    text(
                        "INSERT INTO public.cluster_concepto_financiero "
                        "(cluster_id,concepto_financiero_id,obligatorio) "
                        "VALUES (:cluster,:concept,false)"
                    ),
                    {"cluster": cluster_id, "concept": concept_id},
                )
            await db_session.commit()

            url = f"/api/v1/companies/{company_id}/financial-drafts"
            headers = {"X-CSRF-Token": csrf}
            first = await client.put(
                url,
                json={
                    "periodo": "2026-08-01",
                    "valores": {
                        "CAPEX": "300.0000",
                        "TEST_RUBRO_300": "300.0000",
                        "TEST_MARGEN": "12.5",
                        "TEST_NOTA": "Compra de equipo para produccion",
                    },
                },
                headers=headers,
            )
            assert first.status_code == 200, first.text
            record_id = first.json()["id"]
            assert first.json()["valores"]["TEST_RUBRO_300"] == "300.0000"
            assert first.json()["valores"]["TEST_MARGEN"] == "12.5000"
            assert first.json()["valores"]["TEST_NOTA"] == "Compra de equipo para produccion"

            # The catalog can retire a concept after a draft was saved; history remains readable.
            await db_session.execute(
                text(
                    "UPDATE public.concepto_financiero SET activo=false "
                    "WHERE concepto_financiero_id=:id"
                ),
                {"id": concept_ids[0]},
            )
            await db_session.commit()
            second = await client.put(
                url,
                json={
                    "periodo": "2026-08-01",
                    "revision_borrador": first.json()["revision_borrador"],
                    "valores": {"EFECTIVO": "0"},
                },
                headers=headers,
            )
            detail = await client.get(
                f"/api/v1/companies/{company_id}/financial-drafts/{record_id}"
            )
            assert second.status_code == 200, second.text
            assert second.json()["revision_borrador"] == first.json()["revision_borrador"] + 1
            assert second.json()["valores"]["TEST_RUBRO_300"] == "300.0000"
            assert second.json()["valores"]["CAPEX"] == "300.0000"
            assert second.json()["valores"]["EFECTIVO"] == "0.00"
            assert detail.status_code == 200
            assert detail.json()["valores"]["TEST_RUBRO_300"] == "300.0000"

            third = await client.put(
                url,
                json={
                    "periodo": "2026-08-01",
                    "revision_borrador": second.json()["revision_borrador"],
                    "valores": {},
                    "eliminar": ["TEST_MARGEN"],
                },
                headers=headers,
            )
            assert third.status_code == 200, third.text
            assert "TEST_MARGEN" not in third.json()["valores"]
            assert third.json()["valores"]["TEST_NOTA"] == "Compra de equipo para produccion"

            stale = await client.put(
                url,
                json={
                    "periodo": "2026-08-01",
                    "revision_borrador": second.json()["revision_borrador"],
                    "valores": {"CAPEX": "450"},
                },
                headers=headers,
            )
            assert stale.status_code == 409
            assert stale.json()["error"]["code"] == "FINANCIAL_DRAFT_VERSION_CONFLICT"

            required_delete = await client.put(
                url,
                json={
                    "periodo": "2026-08-01",
                    "revision_borrador": third.json()["revision_borrador"],
                    "eliminar": ["TEST_NOTA"],
                    "valores": {},
                },
                headers=headers,
            )
            unchanged = await client.get(
                f"/api/v1/companies/{company_id}/financial-drafts/{record_id}"
            )

        assert required_delete.status_code == 422
        assert required_delete.json()["error"]["code"] == "FINANCIAL_REQUIRED_INPUT_MISSING"
        assert unchanged.status_code == 200
        assert unchanged.json()["valores"]["TEST_NOTA"] == "Compra de equipo para produccion"
        assert unchanged.json()["valores"]["CAPEX"] == "300.0000"
        persisted = await db_session.scalar(
            text("SELECT count(*) FROM public.registro_financiero WHERE empresa_id=:id"),
            {"id": company_id},
        )
        assert persisted == 1
    finally:
        if company_id:
            await db_session.execute(
                text(
                    "DELETE FROM public.valor_financiero WHERE registro_financiero_id IN "
                    "(SELECT registro_financiero_id FROM public.registro_financiero "
                    "WHERE empresa_id=:id)"
                ),
                {"id": company_id},
            )
            await db_session.execute(
                text("DELETE FROM public.registro_financiero WHERE empresa_id=:id"),
                {"id": company_id},
            )
        if concept_ids:
            await db_session.execute(
                text(
                    "DELETE FROM public.cluster_concepto_financiero "
                    "WHERE concepto_financiero_id=ANY(CAST(:ids AS uuid[]))"
                ),
                {"ids": concept_ids},
            )
            await db_session.execute(
                text(
                    "DELETE FROM public.concepto_financiero "
                    "WHERE concepto_financiero_id=ANY(CAST(:ids AS uuid[]))"
                ),
                {"ids": concept_ids},
            )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)


async def test_financial_draft_metadata_upgrade_preserves_existing_financial_data(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            saved = await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json={
                    "periodo": "2026-10-01",
                    "valores": {"EFECTIVO": "75.00", "CAPEX": "300.0000"},
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert saved.status_code == 200, saved.text
            record_id = saved.json()["id"]

            await db_session.commit()
            config = alembic_config(migrated_database)
            try:
                command.downgrade(config, "0038_company_onboarding")
                command.upgrade(config, "head")
            finally:
                command.upgrade(config, "head")

            recovered = await client.get(
                f"/api/v1/companies/{company_id}/financial-drafts/{record_id}"
            )
        assert recovered.status_code == 200, recovered.text
        assert recovered.json()["valores"]["EFECTIVO"] == "75.00"
        assert recovered.json()["valores"]["CAPEX"] == "300.0000"
        assert recovered.json()["revision_borrador"] == 1
        entered = await db_session.scalar(
            text(
                "SELECT conceptos_ingresados FROM public.registro_financiero "
                "WHERE registro_financiero_id=:id"
            ),
            {"id": record_id},
        )
        assert "EFECTIVO" in entered
    finally:
        await _delete_financial_drafts(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
