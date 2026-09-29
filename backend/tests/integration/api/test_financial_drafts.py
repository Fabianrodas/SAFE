"""Persistencia autenticada de borradores financieros por empresa y periodo."""

import asyncio
import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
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
