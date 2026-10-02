"""Admin normative catalog authorization, versioning, and audit contracts."""

from datetime import date, timedelta
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import cleanup_user, create_user

_CATALOG = "/api/v1/admin/normative-catalog"


@pytest.mark.asyncio
async def test_normative_catalog_requires_admin_access(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, _ = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get(_CATALOG)
        assert anonymous.status_code == 401
        assert anonymous.json()["error"]["code"] == "UNAUTHENTICATED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_admin_normative_parameter_versions_are_forward_only_and_audited(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    first_id: UUID | None = None
    second_id: UUID | None = None
    try:
        today = await db_session.scalar(text("SELECT CURRENT_DATE"))
        assert isinstance(today, date)
        first_start = await db_session.scalar(text("SELECT CURRENT_DATE + 2"))
        second_start = await db_session.scalar(text("SELECT CURRENT_DATE + 12"))
        assert isinstance(first_start, date) and isinstance(second_start, date)

        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            invalid_formula = await admin.post(
                f"{_CATALOG}/rules",
                json={
                    "obligacion_id": "00000000-0000-0000-0000-000000000000",
                    "nombre": "Regla no valida",
                    "formula_monto": "__import__('os').system('whoami')",
                    "vigente_desde": first_start.isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            parameter_payload = {
                "codigo": "ROADMAP_PARAM_TEST",
                "nombre": "Parametro de prueba",
                "categoria": "TRIBUTARIO",
                "tipo_valor": "NUMERO",
                "valor": 12.5,
                "unidad": "USD",
                "fuente": "https://example.com/normativa",
                "vigente_desde": first_start.isoformat(),
                "activo": True,
            }
            csrf_denied = await admin.post(f"{_CATALOG}/parameters", json=parameter_payload)
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            step_up_denied = await admin.post(
                f"{_CATALOG}/parameters",
                json=parameter_payload,
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            created = await admin.post(
                f"{_CATALOG}/parameters",
                json=parameter_payload,
                headers={"X-CSRF-Token": csrf},
            )
            assert created.status_code == 201, created.text
            first_id = UUID(created.json()["id"])
            second = await admin.post(
                f"{_CATALOG}/parameters",
                json={**parameter_payload, "valor": 15.25, "vigente_desde": second_start.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            assert second.status_code == 201, second.text
            second_id = UUID(second.json()["id"])
            backdated = await admin.post(
                f"{_CATALOG}/parameters",
                json={**parameter_payload, "codigo": "ROADMAP_BACKDATED", "vigente_desde": today.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            overlap = await admin.post(
                f"{_CATALOG}/parameters",
                json={**parameter_payload, "codigo": "ROADMAP_PARAM_TEST", "vigente_desde": first_start.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            catalog = await admin.get(_CATALOG)

        assert invalid_formula.status_code == 422
        assert invalid_formula.json()["error"]["code"] == "ADMIN_NORMATIVE_FORMULA_INVALID"
        assert csrf_denied.status_code == 403
        assert csrf_denied.json()["error"]["code"] == "CSRF_TOKEN_MISSING"
        assert step_up_denied.status_code == 403
        assert step_up_denied.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"
        assert backdated.status_code == 422
        assert backdated.json()["error"]["code"] == "ADMIN_NORMATIVE_VERSION_NOT_FUTURE"
        assert overlap.status_code == 409
        assert overlap.json()["error"]["code"] == "ADMIN_NORMATIVE_VERSION_ORDER_INVALID"
        assert catalog.status_code == 200, catalog.text
        versions = [
            item for item in catalog.json()["parameters"] if item["codigo"] == "ROADMAP_PARAM_TEST"
        ]
        assert len(versions) == 2
        closed = next(item for item in versions if item["id"] == str(first_id))
        current = next(item for item in versions if item["id"] == str(second_id))
        assert closed["vigente_hasta"] == (second_start - timedelta(days=1)).isoformat()
        assert current["vigente_desde"] == second_start.isoformat()
        audits = (
            await db_session.execute(
                text(
                    "SELECT accion,valores_anteriores,valores_nuevos FROM public.auditoria_cambio "
                    "WHERE tabla_afectada='parametro_normativo' AND registro_id IN (:first,:second) "
                    "ORDER BY created_at,accion"
                ),
                {"first": first_id, "second": second_id},
            )
        ).mappings().all()
        assert len(audits) == 3
        assert [row["accion"] for row in audits].count("INSERT") == 2
        assert [row["accion"] for row in audits].count("UPDATE") == 1
    finally:
        await db_session.execute(
            text("DELETE FROM public.auditoria_cambio WHERE registro_id IN (:first,:second)"),
            {"first": first_id, "second": second_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE codigo LIKE 'ROADMAP_%'")
        )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)
