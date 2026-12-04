"""Contrato pÃºblico de catÃ¡logos y RUC para onboarding de empresa."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    csrf_token,
)


async def test_company_catalogs_are_seeded_and_exclude_inactive_options(
    migrated_database: str, db_session: AsyncSession
) -> None:
    activity_id = await db_session.scalar(
        text("SELECT actividad_economica_id FROM public.actividad_economica LIMIT 1")
    )
    assert activity_id is not None
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            baseline = await client.get("/api/v1/catalogs/company-onboarding")
            assert baseline.status_code == 200
            assert len(baseline.json()["actividades_economicas"]) == 8
            assert {item["codigo"] for item in baseline.json()["tipos_persona"]} == {
                "NATURAL",
                "JURIDICA",
            }
            assert {item["codigo"] for item in baseline.json()["regimenes_tributarios"]} == {
                "GENERAL",
                "RIMPE_EMPRENDEDOR",
                "RIMPE_NEGOCIO_POPULAR",
            }
            taxpayer_types = {
                item["codigo"]: item for item in baseline.json()["tipos_contribuyente"]
            }
            assert taxpayer_types["RIMPE_EMPRENDEDOR_SOCIEDAD"]["tipo_persona"] == "JURIDICA"
            assert taxpayer_types["RIMPE_EMPRENDEDOR_SOCIEDAD"]["regimen_tributario"] == "RIMPE"
            assert taxpayer_types["RIMPE_EMPRENDEDOR"]["tipo_persona"] == "NATURAL"
            assert taxpayer_types["RIMPE_NEGOCIO_POPULAR"]["tipo_persona"] == "NATURAL"

            await db_session.execute(
                text(
                    "UPDATE public.actividad_economica SET activo=false "
                    "WHERE actividad_economica_id=:id"
                ),
                {"id": activity_id},
            )
            await db_session.commit()
            filtered = await client.get("/api/v1/catalogs/company-onboarding")
    finally:
        await db_session.execute(
            text(
                "UPDATE public.actividad_economica SET activo=true WHERE actividad_economica_id=:id"
            ),
            {"id": activity_id},
        )
        await db_session.commit()

    assert filtered.status_code == 200
    assert activity_id not in {item["id"] for item in filtered.json()["actividades_economicas"]}


async def test_ruc_preflight_requires_session_csrf_and_uses_only_format_rules(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            missing_session = await client.post(
                "/api/v1/catalogs/company-onboarding/validate-ruc",
                json={"ruc": "1792146739001"},
            )
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            csrf = login.cookies["safe_csrf"]
            missing_csrf = await client.post(
                "/api/v1/catalogs/company-onboarding/validate-ruc",
                json={"ruc": "1792146739001"},
            )
            valid = await client.post(
                "/api/v1/catalogs/company-onboarding/validate-ruc",
                json={"ruc": " 1792146739001 "},
                headers={"X-CSRF-Token": csrf},
            )
            malformed = await client.post(
                "/api/v1/catalogs/company-onboarding/validate-ruc",
                json={"ruc": "1792146739002"},
                headers={"X-CSRF-Token": csrf},
            )
            invalid_province = await client.post(
                "/api/v1/catalogs/company-onboarding/validate-ruc",
                json={"ruc": "0099999999001"},
                headers={"X-CSRF-Token": csrf},
            )
            extra_payload = await client.post(
                "/api/v1/catalogs/company-onboarding/validate-ruc",
                json={"ruc": "1792146739001", "valid": True},
                headers={"X-CSRF-Token": csrf},
            )

        assert missing_session.status_code == 401
        assert missing_csrf.status_code == 403
        assert valid.status_code == 200
        assert valid.json()["is_valid"] is True
        assert valid.json()["validation_level"] == "FORMATO"
        assert "no confirma vigencia" in valid.json()["message"]
        assert malformed.status_code == 200
        assert malformed.json()["is_valid"] is False
        assert malformed.json()["code"] == "RUC_ESTABLISHMENT_INVALID"
        assert invalid_province.status_code == 200
        assert invalid_province.json()["is_valid"] is False
        assert invalid_province.json()["code"] == "RUC_PROVINCE_INVALID"
        assert extra_payload.status_code == 422
    finally:
        await db_session.execute(
            text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
        )
        await db_session.commit()
        await cleanup_user(db_session, user_id)
