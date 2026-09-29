"""Confirmación financiera con reemplazo de versiones e historial inmutable."""

import asyncio
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_drafts import (
    _delete_financial_drafts,
    _register_company,
    _use_services_cluster,
)


async def _cleanup_confirmed(session: AsyncSession, company_id: str | None) -> None:
    if company_id is None:
        return
    await session.execute(text("ALTER TABLE public.valor_financiero DISABLE TRIGGER USER"))
    await session.execute(
        text(
            "DELETE FROM public.valor_financiero WHERE registro_financiero_id IN "
            "(SELECT registro_financiero_id FROM public.registro_financiero WHERE empresa_id=:id)"
        ),
        {"id": company_id},
    )
    await session.execute(text("ALTER TABLE public.valor_financiero ENABLE TRIGGER USER"))
    await session.execute(
        text(
            "ALTER TABLE public.registro_financiero DISABLE TRIGGER trg_registro_financiero_delete"
        )
    )
    await session.execute(
        text(
            "ALTER TABLE public.resultado_indicador "
            "DISABLE TRIGGER trg_resultado_indicador_no_delete"
        )
    )
    await session.execute(
        text("DELETE FROM public.registro_financiero WHERE empresa_id=:id"), {"id": company_id}
    )
    await session.execute(
        text(
            "ALTER TABLE public.resultado_indicador "
            "ENABLE TRIGGER trg_resultado_indicador_no_delete"
        )
    )
    await session.execute(
        text("ALTER TABLE public.registro_financiero ENABLE TRIGGER trg_registro_financiero_delete")
    )
    await session.commit()


async def _save_draft(client, company_id: str, csrf: str, values: dict[str, str]):
    return await client.put(
        f"/api/v1/companies/{company_id}/financial-drafts",
        json={"periodo": "2026-10-01", "valores": values},
        headers={"X-CSRF-Token": csrf},
    )


async def _confirm(client, company_id: str, record_id: str, csrf: str):
    return await client.post(
        f"/api/v1/companies/{company_id}/financial-drafts/{record_id}/confirm",
        headers={"X-CSRF-Token": csrf},
    )


async def test_confirmation_is_idempotent_and_replaces_history_without_mutating_values(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            first_draft = await _save_draft(
                client, company_id, csrf, {"EFECTIVO": "100.00", "CAPITAL_SOCIAL": "99.00"}
            )
            first_id = first_draft.json()["id"]
            confirmed = await _confirm(client, company_id, first_id, csrf)
            repeated = await _confirm(client, company_id, first_id, csrf)
            second_draft = await _save_draft(
                client, company_id, csrf, {"EFECTIVO": "200.00", "CAPITAL_SOCIAL": "199.25"}
            )
            second_id = second_draft.json()["id"]
            second_confirmed = await _confirm(client, company_id, second_id, csrf)
            records = await client.get("/api/v1/me/financial-records")
            old_detail = await client.get(
                f"/api/v1/companies/{company_id}/financial-records/{first_id}"
            )

        assert first_draft.status_code == 200, first_draft.text
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["estado"] == "VIGENTE"
        assert confirmed.json()["version"] == 1
        assert confirmed.json()["balance_cuadrado"] is True
        assert confirmed.json()["descuadre_balance"] == "1.00"
        assert repeated.status_code == 200 and repeated.json()["id"] == first_id
        assert repeated.json()["estado"] == "VIGENTE"
        assert second_draft.status_code == 200 and second_id != first_id
        assert second_draft.json()["version"] == 2
        assert second_confirmed.status_code == 200
        assert second_confirmed.json()["estado"] == "VIGENTE"
        assert records.status_code == 200
        assert {(row["version"], row["estado"]) for row in records.json()} == {
            (1, "REEMPLAZADO"),
            (2, "VIGENTE"),
        }
        assert old_detail.status_code == 200
        assert old_detail.json()["valores"]["EFECTIVO"] == "100.00"
        with pytest.raises(DBAPIError):
            await db_session.execute(
                text(
                    "UPDATE public.registro_financiero SET capital_social=0 "
                    "WHERE registro_financiero_id=:id"
                ),
                {"id": UUID(first_id)},
            )
        await db_session.rollback()
        historical_value = await db_session.scalar(
            text(
                "SELECT capital_social FROM public.registro_financiero "
                "WHERE registro_financiero_id=:id"
            ),
            {"id": UUID(first_id)},
        )
        assert historical_value == 99
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_confirmation_rejects_balance_over_one_dollar_without_partial_commit(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(
                client, company_id, csrf, {"EFECTIVO": "100.00", "CAPITAL_SOCIAL": "98.99"}
            )
            rejected = await _confirm(client, company_id, draft.json()["id"], csrf)
            current = await client.get("/api/v1/me/financial-records")
        assert draft.status_code == 200
        assert rejected.status_code == 422
        assert rejected.json()["error"]["code"] == "FINANCIAL_BALANCE_NOT_SQUARED"
        assert current.status_code == 200
        assert len(current.json()) == 1 and current.json()[0]["estado"] == "BORRADOR"
        vigente = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.registro_financiero "
                "WHERE empresa_id=:id AND estado='VIGENTE'"
            ),
            {"id": company_id},
        )
        assert vigente == 0
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_concurrent_confirmation_keeps_one_current_version(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(
                client, company_id, csrf, {"EFECTIVO": "50.00", "CAPITAL_SOCIAL": "50.00"}
            )
            results = await asyncio.gather(
                *(_confirm(client, company_id, draft.json()["id"], csrf) for _ in range(2))
            )
            records = await client.get("/api/v1/me/financial-records")
        assert draft.status_code == 200
        assert all(response.status_code == 200 for response in results)
        assert {response.json()["id"] for response in results} == {draft.json()["id"]}
        assert len(records.json()) == 1 and records.json()[0]["estado"] == "VIGENTE"
        current_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.registro_financiero "
                "WHERE empresa_id=:id AND periodo='2026-10-01' AND estado='VIGENTE'"
            ),
            {"id": company_id},
        )
        assert current_count == 1
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_confirmation_requires_csrf_role_and_company_ownership(
    migrated_database: str, db_session: AsyncSession
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    owner_company: str | None = None
    other_company: str | None = None
    try:
        async with api_client(settings) as client:
            owner_company, owner_csrf = await _register_company(db_session, client, owner_email)
            await _use_services_cluster(db_session, owner_company)
            draft = await _save_draft(
                client,
                owner_company,
                owner_csrf,
                {"EFECTIVO": "20.00", "CAPITAL_SOCIAL": "20.00"},
            )
            other_company, other_csrf = await _register_company(db_session, client, other_email)
            foreign = await _confirm(client, owner_company, draft.json()["id"], other_csrf)
            missing_csrf = await client.post(
                f"/api/v1/companies/{other_company}/financial-drafts/{draft.json()['id']}/confirm"
            )
            collaborator_role = await db_session.scalar(
                text("SELECT rol_id FROM public.rol WHERE codigo='COLABORADOR'")
            )
            await db_session.execute(
                text("UPDATE public.usuario SET rol_id=:role WHERE usuario_id=:id"),
                {"role": collaborator_role, "id": other_id},
            )
            await db_session.commit()
            wrong_role = await _confirm(client, other_company, draft.json()["id"], other_csrf)
        assert draft.status_code == 200
        assert foreign.status_code == 404
        assert foreign.json()["error"]["code"] == "FINANCIAL_DRAFT_NOT_FOUND"
        assert missing_csrf.status_code == 403
        assert wrong_role.status_code == 403
        assert wrong_role.json()["error"]["code"] == "FINANCIAL_DRAFT_FORBIDDEN"
    finally:
        await _delete_financial_drafts(db_session, owner_company)
        await _cleanup_registration(db_session, owner_id, owner_company)
        await _cleanup_registration(db_session, other_id, other_company)
