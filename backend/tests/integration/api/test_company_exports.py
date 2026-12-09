"""Company exports are bounded, owner-scoped JSON downloads with an audit log."""

import json
from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.exports.response_schemas import CompanyExportResponse
from app.modules.exports.service import MAX_EXPORT_BYTES
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import (
    _active_close_values,
    _cleanup_confirmed,
    _confirm,
    _register_company,
    _save_draft,
    _use_services_cluster,
)
from tests.integration.api.test_simulations import (
    _cleanup_simulation_data,
    _seed_scenario,
)


async def test_diagnostic_export_is_json_attachment_audited_and_company_scoped(
    migrated_database: str, db_session: AsyncSession
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    owner_company_id: str | None = None
    other_company_id: str | None = None
    try:
        async with (
            api_client(settings) as owner_client,
            api_client(settings) as other_client,
        ):
            anonymous = await owner_client.get(
                "/api/v1/companies/00000000-0000-4000-8000-000000000001/exports/diagnostic"
            )
            owner_company_id, _ = await _register_company(db_session, owner_client, owner_email)
            other_company_id, _ = await _register_company(db_session, other_client, other_email)
            export = await owner_client.get(
                f"/api/v1/companies/{owner_company_id}/exports/diagnostic"
            )
            foreign = await owner_client.get(
                f"/api/v1/companies/{other_company_id}/exports/diagnostic"
            )
            unknown_kind = await owner_client.get(
                f"/api/v1/companies/{owner_company_id}/exports/private"
            )

        assert anonymous.status_code == 401
        assert export.status_code == 200, export.text
        assert export.headers["content-type"].startswith("application/json")
        assert "attachment" in export.headers["content-disposition"]
        assert export.headers["cache-control"] == "no-store"
        payload = json.loads(export.content)
        CompanyExportResponse.model_validate(payload)
        assert payload["schema_version"] == 1
        assert payload["kind"] == "diagnostic"
        assert payload["company_id"] == owner_company_id
        assert payload["data"]["status"] == "NO_FINANCIAL_DATA"
        assert payload["data"]["score"] is None
        assert foreign.status_code == 404
        assert unknown_kind.status_code == 422

        audit_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.log_sistema WHERE usuario_id=:user_id "
                "AND accion='DATA_EXPORT' AND modulo='COMPANY_EXPORT'"
            ),
            {"user_id": owner_id},
        )
        assert audit_count == 1
    finally:
        await _cleanup_registration(db_session, owner_id, owner_company_id)
        await _cleanup_registration(db_session, other_id, other_company_id)


async def test_export_requires_an_active_owned_company(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
            await db_session.execute(
                text("UPDATE public.empresa SET estado='INACTIVA' WHERE empresa_id=:id"),
                {"id": UUID(company_id)},
            )
            await db_session.commit()
            response = await client.get(f"/api/v1/companies/{company_id}/exports/diagnostic")
            assert response.status_code == 404
            assert response.json()["error"]["code"] == "COMPANY_EXPORT_NOT_FOUND"

            await db_session.execute(
                text("UPDATE public.empresa SET estado='ACTIVA' WHERE empresa_id=:id"),
                {"id": UUID(company_id)},
            )
            await db_session.execute(
                text(
                    "UPDATE public.usuario SET rol_id=(SELECT rol_id FROM public.rol "
                    "WHERE codigo='COLABORADOR') WHERE usuario_id=:user_id"
                ),
                {"user_id": user_id},
            )
            await db_session.commit()
            wrong_role = await client.get(f"/api/v1/companies/{company_id}/exports/diagnostic")
        assert wrong_role.status_code == 403
        assert wrong_role.json()["error"]["code"] == "COMPANY_EXPORT_FORBIDDEN"
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


async def test_oversized_export_returns_413_without_success_audit(
    migrated_database: str,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None

    async def oversized_diagnostic(*_args: object, **_kwargs: object) -> SimpleNamespace:
        return SimpleNamespace(
            model_dump=lambda **_options: {"message": "x" * (MAX_EXPORT_BYTES + 1)}
        )

    monkeypatch.setattr("app.modules.exports.service.get_company_diagnostic", oversized_diagnostic)
    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
            response = await client.get(f"/api/v1/companies/{company_id}/exports/diagnostic")

        assert response.status_code == 413
        assert response.json()["error"]["code"] == "EXPORT_RESOURCE_LIMIT"
        audit_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.log_sistema WHERE usuario_id=:user_id "
                "AND accion='DATA_EXPORT' AND modulo='COMPANY_EXPORT'"
            ),
            {"user_id": user_id},
        )
        assert audit_count == 0
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


async def test_financial_export_contains_persisted_values_and_indicators(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    record_id: UUID | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(client, company_id, csrf, _active_close_values())
            record_id = UUID(draft.json()["id"])
            confirmed = await _confirm(client, company_id, str(record_id), csrf)
            export = await client.get(f"/api/v1/companies/{company_id}/exports/financial")
            usage = await client.get(f"/api/v1/companies/{company_id}/financial-usage")

        assert usage.status_code == 200
        assert usage.json() == {"registros": 1, "vigentes": 1}
        assert confirmed.status_code == 200, confirmed.text
        assert export.status_code == 200, export.text
        records = json.loads(export.content)["data"]
        CompanyExportResponse.model_validate(json.loads(export.content))
        assert len(records) == 1
        record = records[0]
        assert record["id"] == str(record_id)
        assert record["estado"] == "VIGENTE"
        assert record["sin_actividad"] is False
        assert isinstance(record["periodo_cerrado"], bool)
        assert isinstance(record["utilidad_neta"], str)
        assert record["valores"]["EFECTIVO"] == "100.00"
        assert isinstance(record["indicadores"], list)
        liquidity = next(item for item in record["indicadores"] if item["codigo"] == "LIQ_01")
        assert liquidity["umbral_bueno"] == "1.500000"
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_simulation_export_preserves_immutable_result_snapshots(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    scenario_id, _, _ = await _seed_scenario(db_session, formula="AMOUNT * 2")
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    simulation_ids: list[UUID] = []
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            created = await client.post(
                f"/api/v1/companies/{company_id}/simulations",
                json={"scenario_id": str(scenario_id), "inputs": {"AMOUNT": 12}},
                headers={"X-CSRF-Token": csrf},
            )
            assert created.status_code == 201, created.text
            simulation_ids.append(UUID(created.json()["id"]))
            export = await client.get(f"/api/v1/companies/{company_id}/exports/simulation")

        assert export.status_code == 200, export.text
        simulations = json.loads(export.content)["data"]
        CompanyExportResponse.model_validate(json.loads(export.content))
        assert len(simulations) == 1
        simulation = simulations[0]
        assert simulation["id"] == str(simulation_ids[0])
        assert simulation["inputs"][0]["value"] == "12.0000"
        assert simulation["results"][0]["value"] == "24.0000"
        assert simulation["baseline_comparison"] is None
        assert simulation["results"][0]["formula_sha256"]
        assert "formula" not in simulation["results"][0]
    finally:
        await _cleanup_simulation_data(
            db_session, user_id, company_id, [scenario_id], simulation_ids
        )
