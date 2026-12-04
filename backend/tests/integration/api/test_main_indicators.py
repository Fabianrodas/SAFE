"""Indicadores principales por empresa: antes se guardaban solo en memoria del navegador."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import _use_services_cluster
from tests.integration.api.test_financial_drafts import _register_company

CHOICE = ["REN_04", "LIQ_01", "SOL_01", "REN_08"]


def _url(company_id: str) -> str:
    return f"/api/v1/companies/{company_id}/main-indicators"


@pytest.mark.asyncio
async def test_owner_saves_and_reloads_four_main_indicators_in_order(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    company_id: str | None = None
    try:
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            empty = await client.get(_url(company_id))
            assert empty.status_code == 200, empty.text
            assert empty.json() == {"codigos": []}

            saved = await client.put(
                _url(company_id), json={"codigos": CHOICE}, headers={"X-CSRF-Token": csrf}
            )
            assert saved.status_code == 200, saved.text
            assert saved.json() == {"codigos": CHOICE}

            changed = ["SOL_01", "LIQ_01", "REN_08", "REN_04"]
            await client.put(
                _url(company_id), json={"codigos": changed}, headers={"X-CSRF-Token": csrf}
            )
        async with api_client(settings) as fresh:
            await csrf_token(fresh)
            login = await fresh.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": fresh.cookies.get("safe_csrf", "")},
            )
            assert login.status_code == 200
            reloaded = await fresh.get(_url(company_id))
        assert reloaded.json() == {"codigos": changed}
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.indicador_principal_empresa WHERE empresa_id=:id"
                ),
                {"id": company_id},
            )
            == 4
        )
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


@pytest.mark.asyncio
async def test_selection_is_validated_and_owner_scoped(
    migrated_database: str, db_session: AsyncSession
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    collaborator_id, collaborator_email = await create_user(db_session, role_code="COLABORADOR")
    company_id: str | None = None
    other_company: str | None = None
    try:
        settings = Settings(_env_file=None, database_url=migrated_database)
        async with api_client(settings) as other:
            other_company, _ = await _register_company(db_session, other, other_email)
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, owner_email)
            headers = {"X-CSRF-Token": csrf}
            for payload in (
                {"codigos": CHOICE[:3]},
                {"codigos": [*CHOICE, "LIQ_02"]},
                {"codigos": ["LIQ_01", "LIQ_01", "SOL_01", "REN_04"]},
                {"codigos": ["LIQ_01", "SOL_01", "REN_04", "NO_EXISTE"]},
                {"codigos": CHOICE, "empresa_id": str(uuid4())},
                {},
            ):
                rejected = await client.put(_url(company_id), json=payload, headers=headers)
                assert rejected.status_code == 422, (payload, rejected.text)
            assert (await client.put(_url(company_id), json={"codigos": CHOICE})).status_code == 403
            assert (await client.get(_url(other_company))).status_code == 404
            foreign = await client.put(
                _url(other_company), json={"codigos": CHOICE}, headers=headers
            )
            assert foreign.status_code == 404
            assert (await client.get(_url(str(uuid4())))).status_code == 404
        async with api_client(settings) as anonymous:
            assert (await anonymous.get(_url(company_id))).status_code == 401
        async with api_client(settings) as collaborator:
            csrf = await csrf_token(collaborator)
            await collaborator.post(
                "/api/v1/auth/login",
                json={
                    "correo": collaborator_email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert (await collaborator.get(_url(company_id))).status_code in (403, 404)
    finally:
        await _cleanup_registration(db_session, owner_id, company_id)
        await _cleanup_registration(db_session, other_id, other_company)
        await cleanup_user(db_session, collaborator_id)


@pytest.mark.asyncio
async def test_company_catalog_and_main_choices_follow_sector_overrides(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    custom_indicator_id = uuid4()
    disabled_indicator_id: UUID | None = None
    cluster_id: UUID | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
        cluster_id = await db_session.scalar(
            text(
                "SELECT activity.cluster_predeterminado_id "
                "FROM public.empresa company "
                "JOIN public.actividad_economica activity "
                "ON activity.actividad_economica_id=company.actividad_economica_id "
                "WHERE company.empresa_id=:id"
            ),
            {"id": company_id},
        )
        disabled_indicator_id = await db_session.scalar(
            text("SELECT indicador_id FROM public.indicador WHERE codigo='LIQ_01'")
        )
        assert isinstance(cluster_id, UUID)
        assert isinstance(disabled_indicator_id, UUID)
        await db_session.execute(
            text(
                "INSERT INTO public.indicador "
                "(indicador_id,codigo,factor,nombre,formula,formula_validada,unidad,"
                "version_formula,activo) VALUES (:id,:code,'LIQUIDEZ','Caja disponible',"
                "'EFECTIVO / 10',true,'VECES','1.0',false)"
            ),
            {"id": custom_indicator_id, "code": f"SECTOR_{custom_indicator_id.hex[:8].upper()}"},
        )
        await db_session.execute(
            text(
                "INSERT INTO public.cluster_indicador "
                "(cluster_id,indicador_id,es_principal,activo) "
                "VALUES (:cluster,:indicator,true,true),(:cluster,:disabled,false,false)"
            ),
            {
                "cluster": cluster_id,
                "indicator": custom_indicator_id,
                "disabled": disabled_indicator_id,
            },
        )
        await db_session.commit()

        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            csrf = client.cookies.get("safe_csrf", "")
            catalog = await client.get(
                f"/api/v1/companies/{company_id}/financial-indicator-catalog"
            )
            assert catalog.status_code == 200, catalog.text
            available = {item["codigo"]: item for item in catalog.json()["indicadores"]}
            custom_code = next(code for code in available if code.startswith("SECTOR_"))
            assert custom_code in available
            assert available[custom_code]["es_principal"] is True
            assert available[custom_code]["formula"] == "EFECTIVO / 10"
            assert "LIQ_01" not in available

            rejected = await client.put(
                _url(company_id),
                json={"codigos": ["LIQ_01", "SOL_01", "REN_04", "REN_08"]},
                headers={"X-CSRF-Token": csrf},
            )
            assert rejected.status_code == 422
            assert rejected.json()["error"]["code"] == "MAIN_INDICATORS_UNKNOWN"

            saved = await client.put(
                _url(company_id),
                json={"codigos": [custom_code, "SOL_01", "REN_04", "REN_08"]},
                headers={"X-CSRF-Token": csrf},
            )
        assert saved.status_code == 200, saved.text
        assert saved.json()["codigos"][0] == custom_code
    finally:
        if company_id:
            await db_session.execute(
                text("DELETE FROM public.indicador_principal_empresa WHERE empresa_id=:id"),
                {"id": company_id},
            )
        if cluster_id and disabled_indicator_id:
            await db_session.execute(
                text(
                    "DELETE FROM public.cluster_indicador WHERE cluster_id=:cluster "
                    "AND indicador_id=:indicator"
                ),
                {"cluster": cluster_id, "indicator": disabled_indicator_id},
            )
        await db_session.execute(
            text("DELETE FROM public.cluster_indicador WHERE indicador_id=:id"),
            {"id": custom_indicator_id},
        )
        await db_session.execute(
            text("DELETE FROM public.indicador WHERE indicador_id=:id"),
            {"id": custom_indicator_id},
        )
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, company_id)
