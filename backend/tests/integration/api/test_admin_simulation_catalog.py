"""Admin authorization boundary for database-backed simulation configuration."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_CATALOG = "/api/v1/admin/simulation-catalog"


async def _cleanup_scenario(session: AsyncSession, code: str) -> None:
    scenario_id = await session.scalar(
        text("SELECT escenario_id FROM public.escenario_simulacion WHERE codigo=:code"),
        {"code": code},
    )
    if scenario_id is None:
        return
    result_ids = list(
        await session.scalars(
            text(
                "SELECT resultado_escenario_id FROM public.resultado_escenario "
                "WHERE escenario_id=:id"
            ),
            {"id": scenario_id},
        )
    )
    variable_ids = list(
        await session.scalars(
            text(
                "SELECT variable_escenario_id FROM public.variable_escenario WHERE escenario_id=:id"
            ),
            {"id": scenario_id},
        )
    )
    record_ids = [scenario_id, *result_ids, *variable_ids]
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE registro_id=ANY(:ids)"),
        {"ids": record_ids},
    )
    await session.execute(
        text("DELETE FROM public.resultado_escenario WHERE escenario_id=:id"),
        {"id": scenario_id},
    )
    await session.execute(
        text("DELETE FROM public.variable_escenario WHERE escenario_id=:id"),
        {"id": scenario_id},
    )
    await session.execute(
        text("DELETE FROM public.escenario_simulacion WHERE escenario_id=:id"),
        {"id": scenario_id},
    )
    await session.commit()


async def test_scenario_catalog_requires_an_admin_session_and_permission(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get(_CATALOG)
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied = await client.get(_CATALOG)
        assert anonymous.status_code == 401
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_REQUIRED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_admin_can_manage_draft_and_publish_only_valid_scenarios(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    code = f"ROADMAP_{uuid4().hex[:12].upper()}"
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            scenario_payload = {
                "codigo": code,
                "nombre": "Escenario de prueba del catálogo",
                "categoria": "FINANCIERO",
                "descripcion": "Escenario temporal de integración.",
                "activo": False,
            }
            missing_csrf = await admin.post(f"{_CATALOG}/scenarios", json=scenario_payload)
            assert missing_csrf.status_code == 403
            assert missing_csrf.json()["error"]["code"] == "CSRF_TOKEN_MISSING"

            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            missing_step_up = await admin.post(
                f"{_CATALOG}/scenarios",
                json=scenario_payload,
                headers={"X-CSRF-Token": csrf},
            )
            assert missing_step_up.status_code == 403
            assert missing_step_up.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            headers = {"X-CSRF-Token": csrf}

            created = await admin.post(
                f"{_CATALOG}/scenarios", json=scenario_payload, headers=headers
            )
            assert created.status_code == 201, created.text
            scenario_id = UUID(created.json()["id"])
            assert created.json()["estado_publicacion"] == "BORRADOR"
            duplicate_scenario = await admin.post(
                f"{_CATALOG}/scenarios", json=scenario_payload, headers=headers
            )
            assert duplicate_scenario.status_code == 409
            assert (
                duplicate_scenario.json()["error"]["code"] == "ADMIN_SIMULATION_CODE_ALREADY_EXISTS"
            )

            premature_publish = await admin.put(
                f"{_CATALOG}/scenarios/{scenario_id}",
                json=scenario_payload | {"activo": True},
                headers=headers,
            )
            assert premature_publish.status_code == 409
            assert (
                premature_publish.json()["error"]["code"]
                == "ADMIN_SIMULATION_SCENARIO_NOT_PUBLISHABLE"
            )
            assert premature_publish.json()["error"]["message"] == (
                "Completa el escenario con variables numéricas y al menos un resultado numérico "
                "con fórmula válida antes de publicarlo."
            )

            wrong_parent = await admin.post(
                f"{_CATALOG}/variables",
                json={
                    "escenario_id": str(uuid4()),
                    "codigo": "AMOUNT",
                    "nombre": "Monto",
                    "tipo_dato": "NUMERO",
                },
                headers=headers,
            )
            assert wrong_parent.status_code == 404
            assert wrong_parent.json()["error"]["code"] == "ADMIN_SIMULATION_SCENARIO_NOT_FOUND"

            variable_payload = {
                "escenario_id": str(scenario_id),
                "codigo": "AMOUNT",
                "nombre": "Monto",
                "tipo_dato": "NUMERO",
                "unidad": "USD",
                "valor_minimo": "0",
                "valor_maximo": "1000",
                "obligatoria": False,
                "orden_visualizacion": 1,
                "activo": True,
            }
            variable = await admin.post(
                f"{_CATALOG}/variables",
                json=variable_payload,
                headers=headers,
            )
            assert variable.status_code == 201, variable.text
            variable_id = UUID(variable.json()["id"])
            result_payload = {
                "escenario_id": str(scenario_id),
                "codigo": "TOTAL",
                "nombre": "Total",
                "formula": "AMOUNT * 2",
                "tipo_resultado": "MONEDA",
                "unidad": "USD",
                "orden_visualizacion": 1,
                "activo": True,
            }
            malicious_formula = await admin.post(
                f"{_CATALOG}/results",
                json=result_payload | {"codigo": "MALICIOUS", "formula": "__import__('os')"},
                headers=headers,
            )
            assert malicious_formula.status_code == 422
            assert malicious_formula.json()["error"]["code"] == "ADMIN_SIMULATION_FORMULA_INVALID"

            result = await admin.post(f"{_CATALOG}/results", json=result_payload, headers=headers)
            assert result.status_code == 201, result.text
            result_id = UUID(result.json()["id"])
            assert result.json()["formula_validada"] is False
            assert result.json()["version_formula"] == 1
            optional_publish = await admin.put(
                f"{_CATALOG}/scenarios/{scenario_id}",
                json=scenario_payload | {"activo": True},
                headers=headers,
            )
            assert optional_publish.status_code == 409

            required_variable = await admin.put(
                f"{_CATALOG}/variables/{variable_id}",
                json=variable_payload | {"obligatoria": True},
                headers=headers,
            )
            assert required_variable.status_code == 200, required_variable.text
            assert required_variable.json()["obligatoria"] is True
            validated_result = await admin.put(
                f"{_CATALOG}/results/{result_id}", json=result_payload, headers=headers
            )
            assert validated_result.status_code == 200
            assert validated_result.json()["formula_validada"] is True
            client_owned_validation = await admin.put(
                f"{_CATALOG}/results/{result_id}",
                json=result_payload | {"formula_validada": True},
                headers=headers,
            )
            assert client_owned_validation.status_code == 422
            unchanged_formula = await admin.put(
                f"{_CATALOG}/results/{result_id}", json=result_payload, headers=headers
            )
            assert unchanged_formula.status_code == 200
            assert unchanged_formula.json()["version_formula"] == 1
            duplicate_result = await admin.post(
                f"{_CATALOG}/results", json=result_payload, headers=headers
            )
            assert duplicate_result.status_code == 409
            assert (
                duplicate_result.json()["error"]["code"] == "ADMIN_SIMULATION_CODE_ALREADY_EXISTS"
            )

            published = await admin.put(
                f"{_CATALOG}/scenarios/{scenario_id}",
                json=scenario_payload | {"activo": True},
                headers=headers,
            )
            assert published.status_code == 200, published.text
            assert published.json()["estado_publicacion"] == "PUBLICADO"

            unsupported_active_input = await admin.put(
                f"{_CATALOG}/variables/{variable_id}",
                json=variable_payload | {"tipo_dato": "TEXTO"},
                headers=headers,
            )
            assert unsupported_active_input.status_code == 409
            assert (
                unsupported_active_input.json()["error"]["code"]
                == "ADMIN_SIMULATION_SCENARIO_NOT_PUBLISHABLE"
            )

            invalid_active_formula = await admin.put(
                f"{_CATALOG}/results/{result_id}",
                json=result_payload | {"formula": "MISSING_INPUT * 3"},
                headers=headers,
            )
            assert invalid_active_formula.status_code == 409
            assert (
                invalid_active_formula.json()["error"]["code"]
                == "ADMIN_SIMULATION_SCENARIO_NOT_PUBLISHABLE"
            )

            deactivated = await admin.put(
                f"{_CATALOG}/scenarios/{scenario_id}",
                json=scenario_payload | {"activo": False},
                headers=headers,
            )
            assert deactivated.status_code == 200
            invalid_draft_formula = await admin.put(
                f"{_CATALOG}/results/{result_id}",
                json=result_payload | {"formula": "MISSING_INPUT * 3"},
                headers=headers,
            )
            assert invalid_draft_formula.status_code == 200, invalid_draft_formula.text
            assert invalid_draft_formula.json()["formula_validada"] is False
            assert invalid_draft_formula.json()["version_formula"] == 2

            cannot_republish = await admin.put(
                f"{_CATALOG}/scenarios/{scenario_id}",
                json=scenario_payload | {"activo": True},
                headers=headers,
            )
            assert cannot_republish.status_code == 409

            fixed_formula = await admin.put(
                f"{_CATALOG}/results/{result_id}",
                json=result_payload | {"formula": "AMOUNT * 3"},
                headers=headers,
            )
            assert fixed_formula.status_code == 200
            assert fixed_formula.json()["formula_validada"] is True
            assert fixed_formula.json()["version_formula"] == 3

            catalog = await admin.get(_CATALOG)
            assert catalog.status_code == 200, catalog.text
            scenario = next(
                item for item in catalog.json()["scenarios"] if item["id"] == str(scenario_id)
            )
            assert scenario["estado_publicacion"] == "BORRADOR"
            assert scenario["variables"][0]["codigo"] == "AMOUNT"
            assert scenario["variables"][0]["tipo_dato"] == "NUMERO"
            assert scenario["resultados"][0]["formula_validada"] is True
            assert scenario["resultados"][0]["version_formula"] == 3
    finally:
        await _cleanup_scenario(db_session, code)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_cannot_replace_the_monthly_hiring_formula(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    row = (
        (
            await db_session.execute(
                text(
                    "SELECT result.* FROM public.resultado_escenario result "
                    "JOIN public.escenario_simulacion scenario USING (escenario_id) "
                    "WHERE scenario.codigo='CONTRATACION_PERSONAL' AND result.codigo='COSTO_TOTAL'"
                )
            )
        )
        .mappings()
        .one()
    )
    payload = {
        "escenario_id": str(row["escenario_id"]),
        "codigo": row["codigo"],
        "nombre": row["nombre"],
        "descripcion": row["descripcion"],
        "formula": "salarioMensual * mesesSimular",
        "tipo_resultado": row["tipo_resultado"],
        "unidad": row["unidad"],
        "orden_visualizacion": row["orden_visualizacion"],
        "activo": True,
    }
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            rejected = await admin.put(
                f"{_CATALOG}/results/{row['resultado_escenario_id']}",
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
        assert rejected.status_code == 409, rejected.text
        assert rejected.json()["error"]["code"] == "ADMIN_SIMULATION_FORMULA_RESERVED"
    finally:
        await cleanup_user(db_session, admin_id)
