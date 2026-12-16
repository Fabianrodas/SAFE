"""Database-backed scenario rules administered through audited transactions."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any, Literal
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.admin.simulation_catalog_schemas import (
    AdminSimulationResultWrite,
    AdminSimulationScenarioWrite,
    AdminSimulationVariableWrite,
)
from app.modules.simulations.catalog import PUBLISHED_FILTER_SQL
from app.modules.simulations.formulas import SimulationFormulaError, compile_formula
from app.modules.simulations.parameters import (
    HIRING_ENGINE_FORMULAS,
    HIRING_REQUIRED_INPUTS,
    RESERVE_FORMULA_CODE,
    RESERVE_MONTHS_FORMULA_CODE,
    SBU_FORMULA_CODE,
    get_current_sbu,
)

_NUMERIC_INPUT_TYPES = frozenset({"NUMERO", "PORCENTAJE", "MONEDA"})
_NUMERIC_RESULT_TYPES = frozenset({"NUMERO", "PORCENTAJE", "MONEDA"})
_ENTITY: dict[str, tuple[str, str]] = {
    "scenario": ("escenario_simulacion", "escenario_id"),
    "variable": ("variable_escenario", "variable_escenario_id"),
    "result": ("resultado_escenario", "resultado_escenario_id"),
}
_ENUM_CASTS = {
    "categoria": "public.categoria_escenario_enum",
    "tipo_dato": "public.tipo_variable_escenario_enum",
    "tipo_resultado": "public.tipo_resultado_escenario_enum",
}
_WRITE_FIELDS: dict[str, tuple[str, ...]] = {
    "scenario": ("codigo", "nombre", "categoria", "descripcion", "activo"),
    "variable": (
        "escenario_id",
        "codigo",
        "nombre",
        "descripcion",
        "tipo_dato",
        "unidad",
        "valor_minimo",
        "valor_maximo",
        "obligatoria",
        "orden_visualizacion",
        "activo",
    ),
    "result": (
        "escenario_id",
        "codigo",
        "nombre",
        "descripcion",
        "formula",
        "tipo_resultado",
        "unidad",
        "orden_visualizacion",
        "activo",
    ),
}
_AUDIT_TABLES = {
    "scenario": "escenario_simulacion",
    "variable": "variable_escenario",
    "result": "resultado_escenario",
}
_WRITE_TYPES: dict[str, type[Any]] = {
    "scenario": AdminSimulationScenarioWrite,
    "variable": AdminSimulationVariableWrite,
    "result": AdminSimulationResultWrite,
}


def _json_value(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    return value


def _serializable_row(row: Any, id_column: str) -> dict[str, Any]:
    values = {key: _json_value(value) for key, value in dict(row).items() if key != id_column}
    values["id"] = str(row[id_column])
    return values


def _publishable_sql(scenario_alias: str = "scenario") -> str:
    return PUBLISHED_FILTER_SQL.replace("scenario.", f"{scenario_alias}.")


async def _is_publishable(session: AsyncSession, scenario_id: UUID) -> bool:
    return bool(
        await session.scalar(
            text(
                "SELECT EXISTS(SELECT 1 FROM public.escenario_simulacion scenario "  # noqa: S608
                f"WHERE scenario.escenario_id=:id AND {_publishable_sql()})"  # noqa: S608
            ),
            {"id": scenario_id},
        )
    )


def _publication_status(active: bool, publishable: bool) -> str:
    return "PUBLICADO" if active and publishable else "BORRADOR"


async def _lock_scenario(session: AsyncSession, scenario_id: UUID) -> dict[str, Any]:
    row = (
        (
            await session.execute(
                text("SELECT * FROM public.escenario_simulacion WHERE escenario_id=:id FOR UPDATE"),
                {"id": scenario_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "ADMIN_SIMULATION_SCENARIO_NOT_FOUND", "No encontramos el escenario solicitado."
        )
    return dict(row)


async def _require_active_parent_remains_publishable(
    session: AsyncSession, scenario_id: UUID, *, activating: bool = False
) -> None:
    is_active = await session.scalar(
        text("SELECT activo FROM public.escenario_simulacion WHERE escenario_id=:id"),
        {"id": scenario_id},
    )
    if is_active and not await _is_publishable(session, scenario_id):
        raise ConflictError(
            "ADMIN_SIMULATION_SCENARIO_NOT_PUBLISHABLE",
            (
                "Completa el escenario con variables numéricas y al menos un resultado numérico "
                "con fórmula válida antes de publicarlo."
                if activating
                else "Desactiva el escenario antes de guardar un cambio que lo deje incompleto."
            ),
        )


async def _references_are_supported(
    session: AsyncSession, scenario_id: UUID, references: frozenset[str]
) -> bool:
    if not references:
        return True
    row = (
        await session.execute(
            text(
                "SELECT scenario.codigo AS scenario_code,variable.codigo,variable.obligatoria "
                "FROM public.escenario_simulacion scenario "
                "JOIN public.variable_escenario variable USING (escenario_id) "
                "WHERE scenario.escenario_id=:id "
                "AND variable.activo "
                "AND variable.tipo_dato::text = ANY(:types)"
            ),
            {"id": scenario_id, "types": list(_NUMERIC_INPUT_TYPES)},
        )
    ).mappings()
    variables = list(row)
    required = {str(item["codigo"]) for item in variables if item["obligatoria"]}
    scenario_code = (
        str(variables[0]["scenario_code"])
        if variables
        else str(
            await session.scalar(
                text("SELECT codigo FROM public.escenario_simulacion WHERE escenario_id=:id"),
                {"id": scenario_id},
            )
            or ""
        )
    )
    supported_system: set[str] = set()
    if scenario_code == "CONTRATACION_PERSONAL":
        supported_system = {
            SBU_FORMULA_CODE,
            RESERVE_FORMULA_CODE,
            RESERVE_MONTHS_FORMULA_CODE,
            *HIRING_ENGINE_FORMULAS,
        }
        if references & set(HIRING_ENGINE_FORMULAS) and not required >= HIRING_REQUIRED_INPUTS:
            return False
        reserve_refs = {RESERVE_FORMULA_CODE, RESERVE_MONTHS_FORMULA_CODE}
        if references & reserve_refs and not reserve_refs <= references:
            return False
        if references & reserve_refs and not {"salarioMensual", "mesesSimular"} <= required:
            return False
        if (
            references
            & {
                SBU_FORMULA_CODE,
                *HIRING_ENGINE_FORMULAS,
            }
            and await get_current_sbu(session) is None
        ):
            return False
    return references <= required | supported_system


async def _formula_is_valid(
    session: AsyncSession,
    scenario_id: UUID,
    formula: str,
    result_type: str,
) -> bool:
    if result_type not in _NUMERIC_RESULT_TYPES:
        return False
    try:
        references = compile_formula(formula)
    except SimulationFormulaError:
        return False
    return await _references_are_supported(session, scenario_id, references)


async def _refresh_result_validation(
    session: AsyncSession, scenario_id: UUID, actor_id: UUID
) -> None:
    rows = (
        await session.execute(
            text(
                "SELECT resultado_escenario_id,codigo,nombre,descripcion,formula,formula_validada,"
                "tipo_resultado::text AS tipo_resultado,unidad,orden_visualizacion,activo,"
                "version_formula FROM public.resultado_escenario WHERE escenario_id=:id "
                "ORDER BY resultado_escenario_id FOR UPDATE"
            ),
            {"id": scenario_id},
        )
    ).mappings()
    for row in rows:
        desired = await _formula_is_valid(
            session,
            scenario_id,
            str(row["formula"]),
            str(row["tipo_resultado"]),
        )
        if desired == row["formula_validada"]:
            continue
        before = _serializable_row(row, "resultado_escenario_id")
        updated_row = (
            (
                await session.execute(
                    text(
                        "UPDATE public.resultado_escenario SET formula_validada=:valid "
                        "WHERE resultado_escenario_id=:id RETURNING *"
                    ),
                    {"valid": desired, "id": row["resultado_escenario_id"]},
                )
            )
            .mappings()
            .one()
        )
        await record_change(
            session,
            table=_AUDIT_TABLES["result"],
            record_id=row["resultado_escenario_id"],
            action="UPDATE",
            before=before,
            after=_serializable_row(updated_row, "resultado_escenario_id"),
            actor_id=actor_id,
        )


async def list_admin_simulation_catalog(session: AsyncSession) -> dict[str, Any]:
    scenario_rows = (
        (
            await session.execute(
                text(
                    "SELECT scenario.escenario_id,scenario.codigo,scenario.nombre,"
                    "scenario.categoria::text AS categoria,scenario.descripcion,scenario.activo "
                    "FROM public.escenario_simulacion scenario "
                    "ORDER BY scenario.categoria,scenario.nombre,scenario.escenario_id LIMIT 1000"
                )
            )
        )
        .mappings()
        .all()
    )
    variable_rows = (
        (
            await session.execute(
                text(
                    "SELECT variable.variable_escenario_id,variable.escenario_id,variable.codigo,"
                    "variable.nombre,variable.descripcion,variable.tipo_dato::text AS tipo_dato,"
                    "variable.unidad,variable.valor_minimo,variable.valor_maximo,variable.obligatoria,"
                    "variable.orden_visualizacion,variable.activo "
                    "FROM public.variable_escenario variable "
                    "ORDER BY variable.escenario_id,variable.orden_visualizacion,variable.codigo "
                    "LIMIT 10000"
                )
            )
        )
        .mappings()
        .all()
    )
    result_rows = (
        (
            await session.execute(
                text(
                    "SELECT result.resultado_escenario_id,result.escenario_id,result.codigo,"
                    "result.nombre,result.descripcion,result.formula,result.formula_validada,"
                    "result.tipo_resultado::text AS tipo_resultado,result.unidad,"
                    "result.orden_visualizacion,result.activo,result.version_formula "
                    "FROM public.resultado_escenario result "
                    "ORDER BY result.escenario_id,result.orden_visualizacion,result.codigo "
                    "LIMIT 10000"
                )
            )
        )
        .mappings()
        .all()
    )
    published_ids = set(
        await session.scalars(
            text(
                "SELECT scenario.escenario_id FROM public.escenario_simulacion scenario WHERE "  # noqa: S608
                + PUBLISHED_FILTER_SQL
            )
        )
    )

    variables_by_scenario: dict[UUID, list[dict[str, Any]]] = {}
    for row in variable_rows:
        scenario_id = row["escenario_id"]
        variables_by_scenario.setdefault(scenario_id, []).append(
            _serializable_row(row, "variable_escenario_id")
        )
    results_by_scenario: dict[UUID, list[dict[str, Any]]] = {}
    for row in result_rows:
        scenario_id = row["escenario_id"]
        results_by_scenario.setdefault(scenario_id, []).append(
            _serializable_row(row, "resultado_escenario_id")
        )

    scenarios: list[dict[str, Any]] = []
    for row in scenario_rows:
        scenario_id = row["escenario_id"]
        scenario = _serializable_row(row, "escenario_id")
        publishable = scenario_id in published_ids
        scenario["estado_publicacion"] = _publication_status(bool(row["activo"]), publishable)
        scenario["publicable"] = publishable
        scenario["variables"] = variables_by_scenario.get(scenario_id, [])
        scenario["resultados"] = results_by_scenario.get(scenario_id, [])
        scenarios.append(scenario)
    audits = (
        await session.execute(
            text(
                "SELECT audit.auditoria_cambio_id AS id,audit.usuario_id,"
                "actor.correo AS usuario_correo,audit.tabla_afectada,audit.registro_id,"
                "audit.accion,audit.valores_anteriores,audit.valores_nuevos,audit.created_at "
                "FROM public.auditoria_cambio AS audit "
                "LEFT JOIN public.usuario AS actor ON actor.usuario_id=audit.usuario_id "
                "WHERE audit.tabla_afectada=ANY(CAST(:tables AS varchar[])) "
                "ORDER BY audit.created_at DESC LIMIT 200"
            ),
            {"tables": list(_AUDIT_TABLES.values())},
        )
    ).mappings()
    serialized_audits = [
        {
            **_json_value(dict(row)),
            "id": str(row["id"]),
            "usuario_id": str(row["usuario_id"]) if row["usuario_id"] else None,
            "registro_id": str(row["registro_id"]),
        }
        for row in audits
    ]
    return {"scenarios": scenarios, "audits": serialized_audits}


async def _lock_scenario_code(session: AsyncSession, code: str) -> None:
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"admin-simulation-scenario-code:{code}"},
    )


async def _ensure_code_available(
    session: AsyncSession,
    kind: Literal["scenario", "variable", "result"],
    code: str,
    scenario_id: UUID | None,
    exclude_id: UUID | None = None,
) -> None:
    table, id_column = _ENTITY[kind]
    if kind == "scenario":
        condition = "codigo=:code"
        params: dict[str, Any] = {"code": code}
    else:
        condition = "escenario_id=:scenario_id AND codigo=:code"
        params = {"scenario_id": scenario_id, "code": code}
    if exclude_id is not None:
        condition += f" AND {id_column}<>:exclude_id"
        params["exclude_id"] = exclude_id
    duplicate = await session.scalar(
        text(
            f"SELECT EXISTS(SELECT 1 FROM public.{table} WHERE {condition})"  # noqa: S608
        ),
        params,
    )
    if duplicate:
        raise ConflictError(
            "ADMIN_SIMULATION_CODE_ALREADY_EXISTS", "Ya existe un elemento con ese código."
        )


def _columns_sql(fields: tuple[str, ...]) -> str:
    return ",".join(fields)


def _values_sql(fields: tuple[str, ...]) -> str:
    return ",".join(
        f"CAST(:{field} AS {_ENUM_CASTS[field]})" if field in _ENUM_CASTS else f":{field}"
        for field in fields
    )


async def _create(
    session: AsyncSession,
    kind: Literal["scenario", "variable", "result"],
    payload: Any,
    actor_id: UUID,
) -> dict[str, Any]:
    values = payload.model_dump()
    scenario_id = values.get("escenario_id")
    if kind == "scenario":
        await _lock_scenario_code(session, values["codigo"])
        await _ensure_code_available(session, kind, values["codigo"], None)
        record_id = uuid4()
        if values["activo"]:
            raise ConflictError(
                "ADMIN_SIMULATION_SCENARIO_NOT_PUBLISHABLE",
                "Crea el escenario como borrador, agrega entradas y resultados válidos, "
                "y luego publícalo.",
            )
    else:
        if not isinstance(scenario_id, UUID):
            raise ValueError("La regla requiere un escenario válido.")
        await _lock_scenario(session, scenario_id)
        await _ensure_code_available(session, kind, values["codigo"], scenario_id)
        record_id = uuid4()
        if kind == "result":
            values["formula_validada"] = await _formula_is_valid(
                session,
                scenario_id,
                values["formula"],
                values["tipo_resultado"],
            )

    fields = _WRITE_FIELDS[kind]
    if kind == "scenario":
        fields = (*fields, "created_by", "updated_by")
        values["created_by"] = actor_id
        values["updated_by"] = actor_id
    if kind == "result":
        fields = (*fields, "formula_validada")
    _, id_column = _ENTITY[kind]
    table, _ = _ENTITY[kind]
    await session.execute(
        text(
            f"INSERT INTO public.{table} ({id_column},{_columns_sql(fields)}) "  # noqa: S608
            f"VALUES (:id,{_values_sql(fields)}) RETURNING *"  # noqa: S608
        ),
        {"id": record_id, **values},
    )
    if scenario_id is not None:
        await _refresh_result_validation(session, scenario_id, actor_id)
        await _require_active_parent_remains_publishable(session, scenario_id)
    row = (
        (
            await session.execute(
                text(
                    f"SELECT * FROM public.{table} WHERE {id_column}=:id"  # noqa: S608
                ),
                {"id": record_id},
            )
        )
        .mappings()
        .one()
    )
    await record_change(
        session,
        table=_AUDIT_TABLES[kind],
        record_id=record_id,
        action="INSERT",
        after=_serializable_row(row, id_column),
        actor_id=actor_id,
    )
    result = _serializable_row(row, id_column)
    if kind == "scenario":
        result["estado_publicacion"] = "BORRADOR"
    elif scenario_id is not None:
        parent_active = await session.scalar(
            text("SELECT activo FROM public.escenario_simulacion WHERE escenario_id=:id"),
            {"id": scenario_id},
        )
        result["estado_publicacion"] = (
            _publication_status(True, True)
            if parent_active
            else _publication_status(False, await _is_publishable(session, scenario_id))
        )
    return result


async def _update(
    session: AsyncSession,
    kind: Literal["scenario", "variable", "result"],
    record_id: UUID,
    payload: Any,
    actor_id: UUID,
) -> dict[str, Any]:
    table, id_column = _ENTITY[kind]
    values = payload.model_dump()
    activating_scenario = False
    if kind == "scenario":
        await session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
            {"key": f"admin-simulation-scenario-id:{record_id}"},
        )
        current = await _lock_scenario(session, record_id)
        if values["codigo"] != current["codigo"]:
            raise ConflictError(
                "ADMIN_SIMULATION_CODE_IMMUTABLE",
                "El código de un escenario es inmutable después de crearse.",
            )
        scenario_id = record_id
        activating_scenario = not bool(current["activo"]) and bool(values["activo"])
        before = _serializable_row(current, "escenario_id")
    else:
        parent_id = await session.scalar(
            text(
                f"SELECT escenario_id FROM public.{table} WHERE {id_column}=:id"  # noqa: S608
            ),
            {"id": record_id},
        )
        if parent_id is None:
            raise NotFoundError(
                "ADMIN_SIMULATION_RULE_NOT_FOUND", "No encontramos la regla solicitada."
            )
        scenario_id = UUID(str(parent_id))
        await _lock_scenario(session, scenario_id)
        current_row = (
            (
                await session.execute(
                    text(
                        f"SELECT * FROM public.{table} WHERE {id_column}=:id FOR UPDATE"  # noqa: S608
                    ),
                    {"id": record_id},
                )
            )
            .mappings()
            .one_or_none()
        )
        if current_row is None:
            raise NotFoundError(
                "ADMIN_SIMULATION_RULE_NOT_FOUND", "No encontramos la regla solicitada."
            )
        before = _serializable_row(current_row, id_column)
        if values["escenario_id"] != scenario_id:
            raise ConflictError(
                "ADMIN_SIMULATION_RULE_PARENT_IMMUTABLE",
                "No se puede mover una regla a otro escenario.",
            )
        if values["codigo"] != current_row["codigo"]:
            raise ConflictError(
                "ADMIN_SIMULATION_CODE_IMMUTABLE",
                "El código de una regla es inmutable porque puede estar referenciado.",
            )

    if kind == "result":
        if before["formula"] in HIRING_ENGINE_FORMULAS and values["formula"] != before["formula"]:
            raise ConflictError(
                "ADMIN_SIMULATION_FORMULA_RESERVED",
                "Este resultado se calcula mes a mes en SAFE y su fórmula no se puede cambiar.",
            )
        await _ensure_code_available(
            session, kind, values["codigo"], scenario_id, exclude_id=record_id
        )
        values["formula_validada"] = await _formula_is_valid(
            session,
            scenario_id,
            values["formula"],
            values["tipo_resultado"],
        )
        values["version_formula"] = int(before["version_formula"]) + int(
            values["formula"] != before["formula"]
        )
    elif kind == "variable":
        await _ensure_code_available(
            session, kind, values["codigo"], scenario_id, exclude_id=record_id
        )
    fields = _WRITE_FIELDS[kind]
    if kind == "scenario":
        fields = (*fields, "updated_by")
        values["updated_by"] = actor_id
    if kind == "result":
        fields = (*fields, "formula_validada", "version_formula")
    assignments = ",".join(
        (
            f"{field}=CAST(:{field} AS {_ENUM_CASTS[field]})"
            if field in _ENUM_CASTS
            else f"{field}=:{field}"
        )
        for field in fields
    )
    await session.execute(
        text(
            f"UPDATE public.{table} SET {assignments} WHERE {id_column}=:id"  # noqa: S608
        ),
        {"id": record_id, **values},
    )
    if kind in {"variable", "result"}:
        await _refresh_result_validation(session, scenario_id, actor_id)
    await _require_active_parent_remains_publishable(
        session, scenario_id, activating=activating_scenario
    )
    row = (
        (
            await session.execute(
                text(
                    f"SELECT * FROM public.{table} WHERE {id_column}=:id"  # noqa: S608
                ),
                {"id": record_id},
            )
        )
        .mappings()
        .one()
    )
    await record_change(
        session,
        table=_AUDIT_TABLES[kind],
        record_id=record_id,
        action="UPDATE",
        before=_json_value(before),
        after=_serializable_row(row, id_column),
        actor_id=actor_id,
    )
    result = _serializable_row(row, id_column)
    result["estado_publicacion"] = _publication_status(
        bool(
            await session.scalar(
                text("SELECT activo FROM public.escenario_simulacion WHERE escenario_id=:id"),
                {"id": scenario_id},
            )
        ),
        await _is_publishable(session, scenario_id),
    )
    return result


async def create_admin_simulation_scenario(
    session: AsyncSession, payload: AdminSimulationScenarioWrite, *, actor_id: UUID
) -> dict[str, Any]:
    return await _create(session, "scenario", payload, actor_id)


async def update_admin_simulation_scenario(
    session: AsyncSession,
    scenario_id: UUID,
    payload: AdminSimulationScenarioWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    result = await _update(session, "scenario", scenario_id, payload, actor_id)
    result["estado_publicacion"] = _publication_status(
        bool(result["activo"]), await _is_publishable(session, scenario_id)
    )
    return result


async def create_admin_simulation_variable(
    session: AsyncSession, payload: AdminSimulationVariableWrite, *, actor_id: UUID
) -> dict[str, Any]:
    return await _create(session, "variable", payload, actor_id)


async def update_admin_simulation_variable(
    session: AsyncSession,
    variable_id: UUID,
    payload: AdminSimulationVariableWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    return await _update(session, "variable", variable_id, payload, actor_id)


async def create_admin_simulation_result(
    session: AsyncSession, payload: AdminSimulationResultWrite, *, actor_id: UUID
) -> dict[str, Any]:
    try:
        compile_formula(payload.formula)
    except SimulationFormulaError as exc:
        raise UnprocessableError(
            "ADMIN_SIMULATION_FORMULA_INVALID",
            "La fórmula contiene sintaxis u operaciones no permitidas.",
        ) from exc
    return await _create(session, "result", payload, actor_id)


async def update_admin_simulation_result(
    session: AsyncSession,
    result_id: UUID,
    payload: AdminSimulationResultWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    try:
        compile_formula(payload.formula)
    except SimulationFormulaError as exc:
        raise UnprocessableError(
            "ADMIN_SIMULATION_FORMULA_INVALID",
            "La fórmula contiene sintaxis u operaciones no permitidas.",
        ) from exc
    return await _update(session, "result", result_id, payload, actor_id)
