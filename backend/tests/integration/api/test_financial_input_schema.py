"""The active-company input schema is assembled from concepts and cluster rules."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import cleanup_user
from tests.integration.api.test_company_registration import (
    _cleanup_registration,
    _login,
    _registration_payload,
)


async def _registered_company(session: AsyncSession, email: str, client) -> str:
    csrf = await _login(client, email)
    response = await client.post(
        "/api/v1/companies",
        json=await _registration_payload(session),
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def test_financial_schema_requires_company_session_and_filters_by_cluster(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            anonymous = await client.get("/api/v1/me/financial-input-schema")
            company_id = await _registered_company(db_session, email, client)
            activity = await db_session.scalar(
                text(
                    "SELECT actividad_economica_id FROM public.actividad_economica a "
                    "JOIN public.cluster_industria c "
                    "ON c.cluster_id=a.cluster_predeterminado_id "
                    "WHERE a.activo AND c.codigo='MANUFACTURA' ORDER BY a.codigo_ciiu LIMIT 1"
                )
            )
            assert activity is not None
            await db_session.execute(
                text(
                    "UPDATE public.empresa SET actividad_economica_id=:activity "
                    "WHERE empresa_id=:id"
                ),
                {"activity": activity, "id": company_id},
            )
            await db_session.commit()
            manufacturing = await client.get("/api/v1/me/financial-input-schema")
            service_activity = await db_session.scalar(
                text(
                    "SELECT actividad_economica_id FROM public.actividad_economica a "
                    "JOIN public.cluster_industria c "
                    "ON c.cluster_id=a.cluster_predeterminado_id "
                    "WHERE a.activo AND c.codigo='SERVICIOS' ORDER BY a.codigo_ciiu LIMIT 1"
                )
            )
            assert service_activity is not None
            await db_session.execute(
                text(
                    "UPDATE public.empresa SET actividad_economica_id=:activity "
                    "WHERE empresa_id=:id"
                ),
                {"activity": service_activity, "id": company_id},
            )
            await db_session.commit()
            services = await client.get("/api/v1/me/financial-input-schema")

        assert anonymous.status_code == 401
        assert manufacturing.status_code == 200, manufacturing.text
        assert services.status_code == 200, services.text
        manufacturing_inventory = next(
            item for item in manufacturing.json()["conceptos"] if item["codigo"] == "INVENTARIOS"
        )
        services_inventory = next(
            item for item in services.json()["conceptos"] if item["codigo"] == "INVENTARIOS"
        )
        assert manufacturing_inventory["obligatorio"] is True
        assert services_inventory["obligatorio"] is False
        assert manufacturing.json()["cluster"] == "MANUFACTURA"
        assert services.json()["cluster"] == "SERVICIOS"
    finally:
        if company_id is not None:
            await _cleanup_registration(db_session, user_id, company_id)
        else:
            await cleanup_user(db_session, user_id)


async def test_financial_schema_excludes_inactive_concepts_and_non_company_roles(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id = await _registered_company(db_session, email, client)
            await db_session.execute(
                text("UPDATE public.concepto_financiero SET activo=false WHERE codigo='CAPEX'")
            )
            await db_session.commit()
            inactive = await client.get("/api/v1/me/financial-input-schema")
            await db_session.execute(
                text("UPDATE public.concepto_financiero SET activo=true WHERE codigo='CAPEX'")
            )
            await db_session.commit()
            collaborator_role = await db_session.scalar(
                text("SELECT rol_id FROM public.rol WHERE codigo='COLABORADOR'")
            )
            await db_session.execute(
                text("UPDATE public.usuario SET rol_id=:role WHERE usuario_id=:id"),
                {"role": collaborator_role, "id": user_id},
            )
            await db_session.commit()
            forbidden = await client.get("/api/v1/me/financial-input-schema")

        assert inactive.status_code == 200, inactive.text
        assert "CAPEX" not in {item["codigo"] for item in inactive.json()["conceptos"]}
        assert forbidden.status_code == 403
        assert forbidden.json()["error"]["code"] == "FINANCIAL_SCHEMA_FORBIDDEN"
    finally:
        if company_id is not None:
            await _cleanup_registration(db_session, user_id, company_id)
        else:
            await cleanup_user(db_session, user_id)
