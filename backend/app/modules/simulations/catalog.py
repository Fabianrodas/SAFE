"""Read-only simulation scenarios whose configuration is safe to publish."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError
from app.modules.billing.entitlements import get_entitlements
from app.modules.simulations.parameters import get_current_sbu, public_parameter

_SUPPORTED_INPUT_TYPES = ("NUMERO", "PORCENTAJE", "MONEDA")

PUBLISHED_FILTER_SQL = (
    "scenario.activo "
    "AND EXISTS (SELECT 1 FROM public.variable_escenario input "
    "WHERE input.escenario_id=scenario.escenario_id AND input.activo "
    "AND input.tipo_dato IN ('NUMERO','PORCENTAJE','MONEDA')) "
    "AND NOT EXISTS (SELECT 1 FROM public.variable_escenario input "
    "WHERE input.escenario_id=scenario.escenario_id AND input.activo "
    "AND input.tipo_dato NOT IN ('NUMERO','PORCENTAJE','MONEDA')) "
    "AND EXISTS (SELECT 1 FROM public.resultado_escenario output "
    "WHERE output.escenario_id=scenario.escenario_id AND output.activo "
    "AND output.formula_validada "
    "AND output.tipo_resultado IN ('NUMERO','PORCENTAJE','MONEDA')) "
    "AND NOT EXISTS (SELECT 1 FROM public.resultado_escenario output "
    "WHERE output.escenario_id=scenario.escenario_id AND output.activo "
    "AND (NOT output.formula_validada "
    "OR output.tipo_resultado NOT IN ('NUMERO','PORCENTAJE','MONEDA')))"
)


async def _require_simulator_access(session: AsyncSession, user_id: UUID) -> None:
    role = await session.scalar(
        text(
            "SELECT role.codigo FROM public.usuario account "
            "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
            "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
            "AND account.deleted_at IS NULL"
        ),
        {"user_id": user_id},
    )
    if role != "EMPRESA":
        raise ForbiddenError(
            "SIMULATION_SCENARIO_FORBIDDEN", "El catálogo es para cuentas Empresa."
        )

    entitlements = await get_entitlements(session, user_id)
    modules = entitlements["modules"]
    if entitlements["has_entitlements"] is not True or not isinstance(modules, list):
        raise ForbiddenError(
            "SIMULATION_MODULE_FORBIDDEN", "Tu plan no incluye acceso al simulador."
        )
    if "SIMULADOR" not in modules:
        raise ForbiddenError(
            "SIMULATION_MODULE_FORBIDDEN", "Tu plan no incluye acceso al simulador."
        )


async def list_published_scenarios(session: AsyncSession, user_id: UUID) -> list[dict[str, object]]:
    await _require_simulator_access(session, user_id)
    rows = (
        await session.execute(
            text(
                "SELECT scenario.escenario_id,scenario.codigo,scenario.nombre,"
                "scenario.categoria::text AS categoria,scenario.descripcion "
                "FROM public.escenario_simulacion scenario WHERE "
                + PUBLISHED_FILTER_SQL
                + " ORDER BY scenario.categoria,scenario.nombre,scenario.escenario_id LIMIT 100"
            )
        )
    ).mappings()
    return [
        {
            "id": row["escenario_id"],
            "codigo": row["codigo"],
            "nombre": row["nombre"],
            "categoria": row["categoria"],
            "descripcion": row["descripcion"],
            "estado_publicacion": "PUBLICADO",
        }
        for row in rows
    ]


async def get_published_scenario(
    session: AsyncSession, user_id: UUID, scenario_id: UUID
) -> dict[str, object]:
    await _require_simulator_access(session, user_id)
    scenario = (
        (
            await session.execute(
                text(
                    "SELECT scenario.escenario_id,scenario.codigo,scenario.nombre,"
                    "scenario.categoria::text AS categoria,scenario.descripcion "
                    "FROM public.escenario_simulacion scenario WHERE scenario.escenario_id=:id "
                    "AND " + PUBLISHED_FILTER_SQL
                ),
                {"id": scenario_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if scenario is None:
        raise NotFoundError(
            "SIMULATION_SCENARIO_NOT_FOUND", "No encontramos un escenario publicado."
        )

    variables = (
        await session.execute(
            text(
                "SELECT variable_escenario_id,codigo,nombre,descripcion,"
                "tipo_dato::text AS tipo_dato,"
                "unidad,valor_minimo,valor_maximo,obligatoria,orden_visualizacion "
                "FROM public.variable_escenario WHERE escenario_id=:id AND activo "
                "ORDER BY orden_visualizacion,codigo,variable_escenario_id"
            ),
            {"id": scenario_id},
        )
    ).mappings()
    parameter: dict[str, object] | None = None
    if scenario["codigo"] == "CONTRATACION_PERSONAL":
        current_sbu = await get_current_sbu(session)
        if current_sbu is not None:
            parameter = public_parameter(current_sbu)
    results = (
        await session.execute(
            text(
                "SELECT resultado_escenario_id,codigo,nombre,descripcion,formula_validada,"
                "tipo_resultado::text AS tipo_resultado,unidad,orden_visualizacion "
                "FROM public.resultado_escenario WHERE escenario_id=:id AND activo "
                "ORDER BY orden_visualizacion,codigo,resultado_escenario_id"
            ),
            {"id": scenario_id},
        )
    ).mappings()
    serialized_variables = [
        {
            "id": row["variable_escenario_id"],
            "codigo": row["codigo"],
            "nombre": row["nombre"],
            "descripcion": row["descripcion"],
            "tipo_dato": row["tipo_dato"],
            "unidad": row["unidad"],
            "valor_minimo": row["valor_minimo"],
            "valor_maximo": row["valor_maximo"],
            "obligatoria": row["obligatoria"],
            "orden_visualizacion": row["orden_visualizacion"],
        }
        for row in variables
    ]
    if parameter is not None:
        salary = next(
            (item for item in serialized_variables if item["codigo"] == "salarioMensual"), None
        )
        if salary is not None:
            salary["valor_minimo"] = max(
                Decimal(str(salary["valor_minimo"] or 0)), Decimal(str(parameter["valor"]))
            )
    return {
        "id": scenario["escenario_id"],
        "codigo": scenario["codigo"],
        "nombre": scenario["nombre"],
        "categoria": scenario["categoria"],
        "descripcion": scenario["descripcion"],
        "estado_publicacion": "PUBLICADO",
        "variables": serialized_variables,
        "parametros_sistema": [parameter] if parameter is not None else [],
        "resultados": [
            {
                "id": row["resultado_escenario_id"],
                "codigo": row["codigo"],
                "nombre": row["nombre"],
                "descripcion": row["descripcion"],
                "formula_validada": row["formula_validada"],
                "tipo_resultado": row["tipo_resultado"],
                "unidad": row["unidad"],
                "orden_visualizacion": row["orden_visualizacion"],
            }
            for row in results
        ],
    }
