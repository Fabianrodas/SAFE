"""Traceable diagnosis evidence and availability without unapproved health weights."""

from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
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
            draft = await _save_draft(client, company_id, csrf, _active_close_values())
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
        expected_coverage = (
            Decimal(payload["coverage"]["available_indicators"] * 100)
            / Decimal(payload["coverage"]["total_indicators"])
        ).quantize(Decimal("0.01"))
        assert Decimal(payload["coverage"]["percentage"]) == expected_coverage
        assert payload["score"] is None
        assert payload["score_label"] is None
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
            "score_label": None,
            "factors": [],
            "semaphore_counts": {
                "verde": 0,
                "amarillo": 0,
                "rojo": 0,
                "no_disponible": 0,
                "no_interpretable": 0,
            },
            "methodology": {"version": 1, "validated": False, "approved_at": None},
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


_VALUES = {
    "EFECTIVO": "100.00",
    "CUENTAS_COBRAR": "50.00",
    "INVENTARIOS": "20.00",
    "OTROS_ACTIVOS_CORRIENTES": "30.00",
    "ACTIVO_FIJO_NETO": "100.00",
    "OTROS_ACTIVOS_NO_CORRIENTES": "0.00",
    "CUENTAS_PAGAR": "40.00",
    "DEUDA_CORTO_PLAZO": "10.00",
    "OTROS_PASIVOS_CORRIENTES": "0.00",
    "DEUDA_LARGO_PLAZO": "50.00",
    "OTROS_PASIVOS_NO_CORRIENTES": "0.00",
    "CAPITAL_SOCIAL": "100.00",
    "RESULTADOS_ACUMULADOS": "100.00",
    "INGRESOS_OPERACIONALES": "1000.00",
    "OTROS_INGRESOS": "0.00",
    "COSTO_VENTAS": "500.00",
    "GASTOS_ADMINISTRACION": "100.00",
    "GASTOS_VENTAS": "50.00",
    "OTROS_GASTOS_OPERACIONALES": "0.00",
    "GASTOS_FINANCIEROS": "20.00",
    "IMPUESTO_RENTA": "30.00",
}


async def _add_methodology(session: AsyncSession, *, validated: bool) -> UUID:
    methodology_id = await session.scalar(
        text(
            "INSERT INTO public.metodologia_salud (version,validada,puntos_amarillo,aprobado_en) "
            "SELECT MAX(version)+1,:validated,50,CASE WHEN :validated THEN now() END "
            "FROM public.metodologia_salud RETURNING metodologia_salud_id"
        ),
        {"validated": validated},
    )
    await session.commit()
    assert isinstance(methodology_id, UUID)
    return methodology_id


async def test_validated_methodology_returns_weighted_score_from_catalog_weights(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    methodology_id: UUID | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _use_services_cluster(db_session, company_id)
            draft = await _save_draft(client, company_id, csrf, _VALUES)
            await _confirm(client, company_id, draft.json()["id"], csrf)
            pending = (await client.get(f"/api/v1/companies/{company_id}/diagnostic")).json()
            methodology_id = await _add_methodology(db_session, validated=True)
            calculated = await client.get(f"/api/v1/companies/{company_id}/diagnostic")

        assert pending["status"] == "REGLAS_NO_VALIDADA"
        assert pending["score"] is None
        assert pending["factors"] == []
        assert pending["methodology"]["validated"] is False
        assert sum(pending["semaphore_counts"].values()) == 23

        assert calculated.status_code == 200, calculated.text
        payload = calculated.json()
        weights = dict(
            (
                await db_session.execute(
                    text("SELECT codigo,peso_salud_financiera FROM public.indicador")
                )
            )
            .tuples()
            .all()
        )
        points = {"VERDE": Decimal(100), "AMARILLO": Decimal(50), "ROJO": Decimal(0)}
        scored = [
            (weights[item["codigo"]], points[item["semaforo"]])
            for item in payload["evidence"]
            if item["valor"] is not None and item["semaforo"] in points and weights[item["codigo"]]
        ]
        expected = sum(w * p for w, p in scored) / sum(w for w, _ in scored)
        assert payload["status"] == "CALCULADO"
        assert Decimal(payload["score"]) == expected.quantize(Decimal("0.01"))
        assert payload["score_label"] in {"Saludable", "Estable", "En riesgo", "Crítico"}
        assert payload["methodology"]["validated"] is True
        assert float(sum(Decimal(f["weight"]) for f in payload["factors"])) == pytest.approx(
            1, abs=0.001
        )
    finally:
        if methodology_id is not None:
            await db_session.execute(
                text("DELETE FROM public.metodologia_salud WHERE metodologia_salud_id=:id"),
                {"id": methodology_id},
            )
            await db_session.commit()
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
