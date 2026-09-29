"""Traceable diagnosis evidence and availability without unapproved health weights."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import (
    _cleanup_confirmed,
    _confirm,
    _register_company,
    _save_draft,
    _use_services_cluster,
)


async def test_latest_diagnostic_returns_coverage_evidence_and_open_decision_flags(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    record_id: UUID | None = None
    try:
        async with api_client(settings) as client:
            unauthenticated = await client.get(
                "/api/v1/companies/00000000-0000-4000-8000-000000000001/diagnostic"
            )
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(client, company_id, csrf, {})
            record_id = UUID(draft.json()["id"])
            confirmed = await _confirm(client, company_id, str(record_id), csrf)
            diagnostic = await client.get(f"/api/v1/companies/{company_id}/diagnostic")
            missing = await client.get(
                "/api/v1/companies/00000000-0000-4000-8000-000000000001/diagnostic"
            )

        assert unauthenticated.status_code == 401
        assert confirmed.status_code == 200, confirmed.text
        assert diagnostic.status_code == 200, diagnostic.text
        payload = diagnostic.json()
        assert payload["financial_record"]["id"] == str(record_id)
        assert payload["coverage"]["total_indicators"] == 23
        assert payload["coverage"]["available_indicators"] < 23
        assert Decimal(payload["coverage"]["percentage"]) == Decimal(
            payload["coverage"]["available_indicators"] * 100
        ) / Decimal(payload["coverage"]["total_indicators"])
        assert payload["score"] is None
        assert payload["status"] == "REGLAS_NO_VALIDADA"
        assert payload["professional_review_required"] is None
        assert payload["professional_review_status"] == "NOT_CONFIGURED"
        assert payload["recommendations"] == []
        assert payload["evidence"]
        assert all("formula" in item and "formula_version" in item for item in payload["evidence"])
        assert "no sustituye" in payload["disclaimer"].lower()
        assert missing.status_code == 404
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)


async def test_latest_diagnostic_explains_when_company_has_no_confirmed_records(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
            diagnostic = await client.get(f"/api/v1/companies/{company_id}/diagnostic")
        assert diagnostic.status_code == 200, diagnostic.text
        assert diagnostic.json() == {
            "company_id": company_id,
            "status": "NO_FINANCIAL_DATA",
            "financial_record": None,
            "score": None,
            "coverage": {"available_indicators": 0, "total_indicators": 0, "percentage": None},
            "strengths": [],
            "risks": [],
            "recommendations": [],
            "professional_review_required": None,
            "professional_review_status": "NOT_CONFIGURED",
            "evidence": [],
            "disclaimer": (
                "Resumen informativo basado en datos disponibles; "
                "no sustituye asesoría profesional."
            ),
        }
    finally:
        await _cleanup_registration(db_session, user_id, company_id)
