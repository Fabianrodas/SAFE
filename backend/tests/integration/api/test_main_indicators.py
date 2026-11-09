"""Indicadores principales por empresa: antes se guardaban solo en memoria del navegador."""

from uuid import uuid4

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
