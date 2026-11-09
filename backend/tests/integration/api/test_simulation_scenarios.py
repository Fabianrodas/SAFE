"""Only configured, active scenarios are visible to entitled company users."""

from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import _login


async def _cleanup_scenarios(
    session: AsyncSession, user_ids: list[UUID], scenario_ids: list[UUID]
) -> None:
    await session.execute(
        text("DELETE FROM public.variable_escenario WHERE escenario_id=ANY(:ids)"),
        {"ids": scenario_ids},
    )
    await session.execute(
        text("DELETE FROM public.resultado_escenario WHERE escenario_id=ANY(:ids)"),
        {"ids": scenario_ids},
    )
    await session.execute(
        text("DELETE FROM public.escenario_simulacion WHERE escenario_id=ANY(:ids)"),
        {"ids": scenario_ids},
    )
    await session.commit()
    for user_id in user_ids:
        await session.execute(
            text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
        )
        await session.commit()
        await cleanup_user(session, user_id)


async def test_catalog_and_detail_only_expose_active_validated_config(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    scenario_ids = [uuid4() for _ in range(7)]
    (
        published,
        inactive,
        unvalidated,
        without_input,
        unsupported_input,
        boolean_input,
        text_output,
    ) = scenario_ids
    records = [
        (published, "PUBLISHED", True),
        (inactive, "INACTIVE", False),
        (unvalidated, "UNVALIDATED", True),
        (without_input, "WITHOUT_INPUT", True),
        (unsupported_input, "UNSUPPORTED_INPUT", True),
        (boolean_input, "BOOLEAN_INPUT", True),
        (text_output, "TEXT_OUTPUT", True),
    ]
    for scenario_id, code, active in records:
        await db_session.execute(
            text(
                "INSERT INTO public.escenario_simulacion "
                "(escenario_id,codigo,nombre,categoria,descripcion,activo) "
                "VALUES (:id,:code,:name,'FINANCIERO','Description',:active)"
            ),
            {"id": scenario_id, "code": code, "name": f"Scenario {code}", "active": active},
        )
    for scenario_id in (
        published,
        inactive,
        unvalidated,
        unsupported_input,
        boolean_input,
        text_output,
    ):
        tipo_dato = (
            "FECHA"
            if scenario_id == unsupported_input
            else "BOOLEANO"
            if scenario_id == boolean_input
            else "MONEDA"
        )
        await db_session.execute(
            text(
                "INSERT INTO public.variable_escenario "
                "(escenario_id,codigo,nombre,tipo_dato,unidad,valor_minimo,valor_maximo,"
                "obligatoria,orden_visualizacion) "
                "VALUES (:id,'amount','Amount',:tipo_dato,'USD',1,100,true,1)"
            ),
            {"id": scenario_id, "tipo_dato": tipo_dato},
        )
    for scenario_id, validated in (
        (published, True),
        (inactive, True),
        (unvalidated, False),
        (unsupported_input, True),
        (boolean_input, True),
        (text_output, True),
    ):
        await db_session.execute(
            text(
                "INSERT INTO public.resultado_escenario "
                "(escenario_id,codigo,nombre,formula,formula_validada,tipo_resultado,unidad) "
                "VALUES (:id,'TOTAL','Total','amount * 2',:validated,:tipo_resultado,'USD')"
            ),
            {
                "id": scenario_id,
                "validated": validated,
                "tipo_resultado": "TEXTO" if scenario_id == text_output else "MONEDA",
            },
        )
    await db_session.commit()

    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get("/api/v1/simulation-scenarios")
            await _login(client, email)
            catalog = await client.get("/api/v1/simulation-scenarios")
            detail = await client.get(f"/api/v1/simulation-scenarios/{published}")
            hidden_inactive = await client.get(f"/api/v1/simulation-scenarios/{inactive}")
            hidden_unvalidated = await client.get(f"/api/v1/simulation-scenarios/{unvalidated}")
            hidden_incomplete = await client.get(f"/api/v1/simulation-scenarios/{without_input}")
            hidden_unsupported = await client.get(
                f"/api/v1/simulation-scenarios/{unsupported_input}"
            )
            hidden_boolean = await client.get(f"/api/v1/simulation-scenarios/{boolean_input}")
            hidden_text_output = await client.get(f"/api/v1/simulation-scenarios/{text_output}")
        assert anonymous.status_code == 401
        assert catalog.status_code == 200, catalog.text
        # D65: el catálogo base incluye los escenarios iniciales; aquí solo cuentan los sembrados.
        own = {str(scenario_id) for scenario_id in scenario_ids}
        assert [item["codigo"] for item in catalog.json() if item["id"] in own] == ["PUBLISHED"]
        assert detail.status_code == 200, detail.text
        assert detail.json()["estado_publicacion"] == "PUBLICADO"
        assert detail.json()["variables"] == [
            {
                "id": detail.json()["variables"][0]["id"],
                "codigo": "amount",
                "nombre": "Amount",
                "descripcion": None,
                "tipo_dato": "MONEDA",
                "unidad": "USD",
                "valor_minimo": "1.0000",
                "valor_maximo": "100.0000",
                "obligatoria": True,
                "orden_visualizacion": 1,
            }
        ]
        assert detail.json()["resultados"][0]["formula_validada"] is True
        assert "formula" not in detail.json()["resultados"][0]
        assert hidden_inactive.status_code == 404
        assert hidden_unvalidated.status_code == 404
        assert hidden_incomplete.status_code == 404
        assert hidden_unsupported.status_code == 404
        assert hidden_boolean.status_code == 404
        assert hidden_text_output.status_code == 404
    finally:
        await _cleanup_scenarios(db_session, [user_id], scenario_ids)


async def test_scenario_catalog_requires_simulator_entitlement(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session)
    await db_session.execute(
        text(
            "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
            "SELECT :user_id,plan_id,'ACTIVA',CURRENT_DATE,NULL FROM public.plan "
            "WHERE codigo='ESENCIAL'"
        ),
        {"user_id": user_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            response = await client.get("/api/v1/simulation-scenarios")
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "SIMULATION_MODULE_FORBIDDEN"
    finally:
        await _cleanup_scenarios(db_session, [user_id], [])


async def test_non_company_role_cannot_read_simulation_catalog(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    collaborator_role = await db_session.scalar(
        text("SELECT rol_id FROM public.rol WHERE codigo='COLABORADOR'")
    )
    await db_session.execute(
        text("UPDATE public.usuario SET rol_id=:role WHERE usuario_id=:id"),
        {"role": collaborator_role, "id": user_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            response = await client.get("/api/v1/simulation-scenarios")
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "SIMULATION_SCENARIO_FORBIDDEN"
    finally:
        await _cleanup_scenarios(db_session, [user_id], [])


async def test_catalog_is_empty_when_no_scenario_configuration_is_published(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    # D65 publica dos escenarios iniciales: se desactivan para probar
    # el catálogo sin nada publicado.
    initial = ("CONTRATACION_PERSONAL", "AUMENTO_VENTAS")
    await db_session.execute(
        text("UPDATE public.escenario_simulacion SET activo=false WHERE codigo = ANY(:codes)"),
        {"codes": list(initial)},
    )
    await db_session.commit()
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            response = await client.get("/api/v1/simulation-scenarios")
        assert response.status_code == 200, response.text
        assert response.json() == []
    finally:
        await db_session.execute(
            text("UPDATE public.escenario_simulacion SET activo=true WHERE codigo = ANY(:codes)"),
            {"codes": list(initial)},
        )
        await db_session.commit()
        await _cleanup_scenarios(db_session, [user_id], [])
