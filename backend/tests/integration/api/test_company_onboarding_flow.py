"""Persisted first-entry tour, mock checkout, and company-registration flow."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    create_user,
    csrf_token,
)
from tests.integration.api.test_company_registration import (
    _cleanup_registration,
    _registration_payload,
)


async def _login(client, email: str) -> str:
    token = await csrf_token(client)
    response = await client.post(
        "/api/v1/auth/login",
        json={"correo": email, "password": VALID_CREDENTIAL},
        headers={"X-CSRF-Token": token},
    )
    assert response.status_code == 200, response.text
    return response.cookies["safe_csrf"]


async def _create_user_at_stage(session: AsyncSession, state: str) -> tuple[uuid.UUID, str]:
    user_id, email = await create_user(session)
    await session.execute(
        text(
            "INSERT INTO public.onboarding_empresa (usuario_id, estado) VALUES (:user_id, :state)"
        ),
        {"user_id": user_id, "state": state},
    )
    await session.commit()
    return user_id, email


@pytest.mark.parametrize("plan_code", ["ESENCIAL", "CRECIMIENTO", "CORPORATIVO"])
async def test_onboarding_persists_across_logout_and_grants_every_company_module(
    migrated_database: str,
    db_session: AsyncSession,
    plan_code: str,
) -> None:
    user_id, email = await _create_user_at_stage(db_session, "PENDIENTE_TOUR")
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            me = await client.get("/api/v1/auth/me")
            assert me.json()["user"]["onboarding_state"] == "PENDIENTE_TOUR"
            onboarding = await client.get("/api/v1/auth/onboarding")
            assert onboarding.json()["estado"] == "PENDIENTE_TOUR"

            premature_plan = await client.post(
                "/api/v1/auth/onboarding/mock-checkout",
                json={"plan_code": "ESENCIAL"},
                headers={"X-CSRF-Token": csrf},
            )
            payload = await _registration_payload(db_session)
            premature_company = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
            assert premature_plan.status_code == 409
            assert premature_plan.json()["error"]["code"] == "ONBOARDING_TOUR_REQUIRED"
            assert premature_company.status_code == 409
            assert premature_company.json()["error"]["code"] == "ONBOARDING_PLAN_REQUIRED"

            # Leaving during the initial tour also resumes at the tour.
            await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
            csrf = await _login(client, email)
            me = await client.get("/api/v1/auth/me")
            assert me.json()["user"]["onboarding_state"] == "PENDIENTE_TOUR"

            finished_tour = await client.post(
                "/api/v1/auth/onboarding/tour-complete", headers={"X-CSRF-Token": csrf}
            )
            assert finished_tour.status_code == 200
            assert finished_tour.json()["estado"] == "PENDIENTE_PLAN"

            # Leaving before checkout resumes at plan selection.
            await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
            csrf = await _login(client, email)
            me = await client.get("/api/v1/auth/me")
            assert me.json()["user"]["onboarding_state"] == "PENDIENTE_PLAN"

            checkout = await client.post(
                "/api/v1/auth/onboarding/mock-checkout",
                json={"plan_code": plan_code},
                headers={"X-CSRF-Token": csrf},
            )
            assert checkout.status_code == 200
            assert checkout.json()["estado"] == "PENDIENTE_EMPRESA"
            assert checkout.json()["pago_simulado"] is True

            # The mock purchase is idempotent; retries cannot change the chosen plan.
            repeated_checkout = await client.post(
                "/api/v1/auth/onboarding/mock-checkout",
                json={"plan_code": "ESENCIAL" if plan_code != "ESENCIAL" else "CRECIMIENTO"},
                headers={"X-CSRF-Token": csrf},
            )
            assert repeated_checkout.status_code == 200
            assert repeated_checkout.json()["plan_codigo"] == plan_code

            access = await client.get("/api/v1/me/entitlements")
            assert access.status_code == 200
            assert access.json()["has_entitlements"] is True
            assert set(access.json()["modules"]) == {
                "EMPRESAS",
                "FINANZAS",
                "OBLIGACIONES",
                "SIMULADOR",
                "MARKETPLACE",
                "TUTORIALES",
                "NOTIFICACIONES",
                "SUSCRIPCIONES",
            }
            assert access.json()["plan"]["codigo"] == "CORPORATIVO"

            # Leaving after checkout resumes at company registration, not plan selection.
            await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
            csrf = await _login(client, email)
            me = await client.get("/api/v1/auth/me")
            assert me.json()["user"]["onboarding_state"] == "PENDIENTE_EMPRESA"

            created = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
            assert created.status_code == 201, created.text
            company_id = created.json()["id"]
            me = await client.get("/api/v1/auth/me")
            assert me.json()["user"]["onboarding_state"] == "COMPLETADO"
            assert me.json()["user"]["active_company_id"] == company_id
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


async def test_existing_company_registration_accounts_keep_legacy_flow(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_user(session=db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    company_id: str | None = None
    try:
        # A user inserted outside the public signup flow represents a legacy account.
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            created = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert created.status_code == 201, created.text
        company_id = created.json()["id"]
    finally:
        await _cleanup_registration(db_session, user_id, company_id)
