"""Validate, calculate and persist an immutable simulation in one transaction."""

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation, localcontext
from hashlib import sha256
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError, UnprocessableError
from app.modules.billing.entitlements import enforce_limit, get_entitlements
from app.modules.simulations.catalog import PUBLISHED_FILTER_SQL
from app.modules.simulations.formulas import SimulationFormulaError, evaluate_formula

_MAX_DECIMAL = Decimal("99999999999999.9999")
_FOUR_PLACES = Decimal("0.0001")
_DISCLAIMER = (
    "Resultado orientativo basado en los valores ingresados y la fórmula validada guardada. "
    "No compara automáticamente con valores financieros reales porque el escenario no define "
    "esa correspondencia; no sustituye asesoría profesional."
)


async def _require_company_and_simulator(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> None:
    context = (
        (
            await session.execute(
                text(  # noqa: S608 - trusted static SQL fragment shared with scenario catalog
                    "SELECT role.codigo AS role, company.empresa_id "
                    "FROM public.usuario account "
                    "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
                    "LEFT JOIN public.empresa company ON company.usuario_id=account.usuario_id "
                    "AND company.empresa_id=:company_id AND company.estado='ACTIVA' "
                    "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
                    "AND account.deleted_at IS NULL"
                ),
                {"user_id": user_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if context is None or context["role"] != "EMPRESA":
        raise ForbiddenError(
            "SIMULATION_COMPANY_FORBIDDEN", "Solo una cuenta Empresa puede usar simulaciones."
        )
    if context["empresa_id"] is None:
        raise NotFoundError("SIMULATION_COMPANY_NOT_FOUND", "No encontramos la empresa solicitada.")
    entitlements = await get_entitlements(session, user_id)
    modules = entitlements["modules"]
    if (
        entitlements["has_entitlements"] is not True
        or not isinstance(modules, list)
        or "SIMULADOR" not in modules
    ):
        raise ForbiddenError(
            "SIMULATION_MODULE_FORBIDDEN", "Tu plan no incluye acceso al simulador."
        )


async def _published_definition(
    session: AsyncSession, scenario_id: UUID
) -> tuple[dict[str, object], list[dict[str, object]], list[dict[str, object]]]:
    scenario = (
        (
            await session.execute(
                text(
                    "SELECT scenario.escenario_id,scenario.codigo,scenario.nombre,"
                    "scenario.categoria::text AS categoria "
                    "FROM public.escenario_simulacion scenario "
                    "WHERE scenario.escenario_id=:id AND " + PUBLISHED_FILTER_SQL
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
                "SELECT variable_escenario_id,codigo,nombre,tipo_dato::text AS tipo_dato,unidad,"
                "valor_minimo,valor_maximo,obligatoria "
                "FROM public.variable_escenario WHERE escenario_id=:id AND activo "
                "ORDER BY orden_visualizacion,codigo,variable_escenario_id"
            ),
            {"id": scenario_id},
        )
    ).mappings()
    results = (
        await session.execute(
            text(
                "SELECT resultado_escenario_id,codigo,nombre,formula,formula_validada,"
                "version_formula,"
                "tipo_resultado::text AS tipo_resultado,unidad "
                "FROM public.resultado_escenario WHERE escenario_id=:id AND activo "
                "ORDER BY orden_visualizacion,codigo,resultado_escenario_id"
            ),
            {"id": scenario_id},
        )
    ).mappings()
    return dict(scenario), [dict(row) for row in variables], [dict(row) for row in results]


def _invalid_input(errors: dict[str, list[str]]) -> UnprocessableError:
    return UnprocessableError(
        "SIMULATION_INPUT_INVALID",
        "Revisa los valores de entrada del escenario.",
        field_errors=errors,
    )


async def create_simulation(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    scenario_id: UUID,
    inputs: dict[str, Decimal],
) -> dict[str, object]:
    await _require_company_and_simulator(session, user_id, company_id)
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"simulation-quota:{user_id}"},
    )
    current_count = await session.scalar(
        text(
            "SELECT count(*) FROM public.simulacion WHERE created_by=:user_id "
            "AND created_at>=date_trunc('month',CURRENT_TIMESTAMP)"
        ),
        {"user_id": user_id},
    )
    await enforce_limit(session, user_id, "SIMULACIONES_MENSUALES", int(current_count or 0))

    scenario, variables, results = await _published_definition(session, scenario_id)
    input_by_code = {str(variable["codigo"]): variable for variable in variables}
    errors: dict[str, list[str]] = {}
    for code in inputs:
        if code not in input_by_code:
            errors[code] = ["unknown"]
    normalized: dict[str, Decimal] = {}
    persisted_inputs: list[dict[str, object]] = []
    for code, variable in input_by_code.items():
        if code not in inputs:
            if variable["obligatoria"]:
                errors[code] = ["required"]
            continue
        value = inputs[code]
        if not value.is_finite() or len(str(value)) > 64:
            errors[code] = ["finite_number_required"]
            continue
        try:
            with localcontext() as context:
                context.prec = 40
                stored_value = value.quantize(_FOUR_PLACES, rounding=ROUND_HALF_UP)
        except InvalidOperation:
            errors[code] = ["precision_out_of_range"]
            continue
        if value != stored_value or abs(stored_value) > _MAX_DECIMAL:
            errors[code] = ["precision_out_of_range"]
            continue
        minimum = variable["valor_minimo"]
        maximum = variable["valor_maximo"]
        if (isinstance(minimum, Decimal) and value < minimum) or (
            isinstance(maximum, Decimal) and value > maximum
        ):
            errors[code] = ["out_of_bounds"]
            continue
        normalized[code] = stored_value
        persisted_inputs.append(
            {
                "id": uuid4(),
                "variable_id": variable["variable_escenario_id"],
                "codigo": code,
                "nombre": variable["nombre"],
                "tipo_dato": variable["tipo_dato"],
                "unidad": variable["unidad"],
                "minimum": minimum,
                "maximum": maximum,
                "required": variable["obligatoria"],
                "value": stored_value,
            }
        )
    if errors:
        raise _invalid_input(errors)

    calculated: list[dict[str, object]] = []
    for result in results:
        formula = str(result["formula"])
        try:
            with localcontext() as context:
                context.prec = 50
                value = evaluate_formula(formula, normalized)
                stored_value = value.quantize(_FOUR_PLACES, rounding=ROUND_HALF_UP)
        except (SimulationFormulaError, InvalidOperation) as exc:
            raise UnprocessableError(
                "SIMULATION_FORMULA_INVALID",
                "La configuración del escenario no pudo calcularse de forma segura.",
            ) from exc
        if not stored_value.is_finite() or abs(stored_value) > _MAX_DECIMAL:
            raise UnprocessableError(
                "SIMULATION_FORMULA_INVALID",
                "La configuración del escenario produjo un valor fuera de rango.",
            )
        calculated.append(
            {
                "id": uuid4(),
                "result_id": result["resultado_escenario_id"],
                "codigo": result["codigo"],
                "nombre": result["nombre"],
                "tipo_resultado": result["tipo_resultado"],
                "unidad": result["unidad"],
                "formula": formula,
                "formula_sha256": sha256(formula.encode("utf-8")).hexdigest(),
                "formula_validada": result["formula_validada"],
                "version_formula": result["version_formula"],
                "value": stored_value,
            }
        )

    simulation_id = uuid4()
    run = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.simulacion "
                    "(simulacion_id,empresa_id,escenario_id,created_by,escenario_codigo_snapshot,"
                    "escenario_nombre_snapshot,escenario_categoria_snapshot) "
                    "VALUES (:id,:company_id,:scenario_id,:user_id,:scenario_code,:scenario_name,"
                    "CAST(:scenario_category AS public.categoria_escenario_enum)) "
                    "RETURNING created_at,completed_at"
                ),
                {
                    "id": simulation_id,
                    "company_id": company_id,
                    "scenario_id": scenario_id,
                    "user_id": user_id,
                    "scenario_code": scenario["codigo"],
                    "scenario_name": scenario["nombre"],
                    "scenario_category": scenario["categoria"],
                },
            )
        )
        .mappings()
        .one()
    )
    for item in persisted_inputs:
        await session.execute(
            text(
                "INSERT INTO public.entrada_simulacion "
                "(entrada_simulacion_id,simulacion_id,variable_escenario_id,valor_numerico,variable_codigo_snapshot,"
                "variable_nombre_snapshot,variable_tipo_dato_snapshot,unidad_snapshot,"
                "valor_minimo_snapshot,valor_maximo_snapshot,obligatoria_snapshot) "
                "VALUES (:id,:simulation_id,:variable_id,:value,:codigo,:nombre,"
                "CAST(:tipo_dato AS public.tipo_variable_escenario_enum),:unidad,:minimum,"
                ":maximum,:required)"
            ),
            {"simulation_id": simulation_id, **item},
        )
    for item in calculated:
        await session.execute(
            text(
                "INSERT INTO public.resultado_simulacion "
                "(resultado_simulacion_id,simulacion_id,resultado_escenario_id,valor_numerico,explicacion,codigo_snapshot,"
                "nombre_snapshot,formula_snapshot,formula_sha256,formula_validada_snapshot,"
                "version_formula_snapshot,"
                "tipo_resultado_snapshot,unidad_snapshot) "
                "VALUES (:id,:simulation_id,:result_id,:value,'Cálculo orientativo del escenario.',"
                ":codigo,:nombre,:formula,:formula_sha256,:formula_validada,:version_formula,"
                "CAST(:tipo_resultado AS public.tipo_resultado_escenario_enum),:unidad)"
            ),
            {"simulation_id": simulation_id, **item},
        )
    return {
        "id": simulation_id,
        "empresa_id": company_id,
        "escenario_id": scenario_id,
        "codigo_escenario": scenario["codigo"],
        "nombre_escenario": scenario["nombre"],
        "categoria_escenario": scenario["categoria"],
        "created_at": run["created_at"],
        "completed_at": run["completed_at"],
        "inputs": [
            {
                "id": item["id"],
                "codigo": item["codigo"],
                "nombre": item["nombre"],
                "tipo_dato": item["tipo_dato"],
                "unidad": item["unidad"],
                "value": item["value"],
                "valor_minimo": item["minimum"],
                "valor_maximo": item["maximum"],
                "obligatoria": item["required"],
            }
            for item in persisted_inputs
        ],
        "results": [
            {
                "id": item["id"],
                "codigo": item["codigo"],
                "nombre": item["nombre"],
                "tipo_resultado": item["tipo_resultado"],
                "unidad": item["unidad"],
                "value": item["value"],
                "formula_sha256": item["formula_sha256"],
                "formula_validada": item["formula_validada"],
                "version_formula": item["version_formula"],
                "nivel_riesgo": None,
                "explicacion": "Cálculo orientativo del escenario.",
                "recomendacion": None,
            }
            for item in calculated
        ],
        "baseline_comparison_status": "NOT_CONFIGURED",
        "baseline_comparison": None,
        "disclaimer": _DISCLAIMER,
    }


async def get_simulation_detail(
    session: AsyncSession, user_id: UUID, company_id: UUID, simulation_id: UUID
) -> dict[str, object]:
    await _require_company_and_simulator(session, user_id, company_id)
    run = (
        (
            await session.execute(
                text(
                    "SELECT simulacion_id,empresa_id,escenario_id,escenario_codigo_snapshot,"
                    "escenario_nombre_snapshot,escenario_categoria_snapshot::text AS categoria,"
                    "created_at,completed_at FROM public.simulacion "
                    "WHERE simulacion_id=:id AND empresa_id=:company_id"
                ),
                {"id": simulation_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if run is None:
        raise NotFoundError("SIMULATION_NOT_FOUND", "No encontramos la simulación solicitada.")
    inputs = (
        await session.execute(
            text(
                "SELECT entry.entrada_simulacion_id,entry.variable_codigo_snapshot AS codigo,"
                "entry.variable_nombre_snapshot AS nombre,"
                "entry.variable_tipo_dato_snapshot::text AS tipo_dato,"
                "entry.unidad_snapshot AS unidad,"
                "entry.valor_numerico AS value,entry.valor_minimo_snapshot AS valor_minimo,"
                "entry.valor_maximo_snapshot AS valor_maximo,"
                "entry.obligatoria_snapshot AS obligatoria "
                "FROM public.entrada_simulacion entry WHERE entry.simulacion_id=:id "
                "ORDER BY entry.variable_codigo_snapshot,entry.entrada_simulacion_id"
            ),
            {"id": simulation_id},
        )
    ).mappings()
    results = (
        await session.execute(
            text(
                "SELECT result.resultado_simulacion_id,result.codigo_snapshot AS codigo,"
                "result.nombre_snapshot AS nombre,"
                "result.tipo_resultado_snapshot::text AS tipo_resultado,"
                "result.unidad_snapshot AS unidad,result.valor_numerico AS value,"
                "result.formula_sha256,result.formula_validada_snapshot AS formula_validada,"
                "result.version_formula_snapshot AS version_formula,"
                "result.nivel_riesgo::text AS nivel_riesgo,result.explicacion,result.recomendacion "
                "FROM public.resultado_simulacion result WHERE result.simulacion_id=:id "
                "ORDER BY result.codigo_snapshot,result.resultado_simulacion_id"
            ),
            {"id": simulation_id},
        )
    ).mappings()
    return {
        "id": run["simulacion_id"],
        "empresa_id": run["empresa_id"],
        "escenario_id": run["escenario_id"],
        "codigo_escenario": run["escenario_codigo_snapshot"],
        "nombre_escenario": run["escenario_nombre_snapshot"],
        "categoria_escenario": run["categoria"],
        "created_at": run["created_at"],
        "completed_at": run["completed_at"],
        "inputs": [
            {
                "id": row["entrada_simulacion_id"],
                "codigo": row["codigo"],
                "nombre": row["nombre"],
                "tipo_dato": row["tipo_dato"],
                "unidad": row["unidad"],
                "value": row["value"],
                "valor_minimo": row["valor_minimo"],
                "valor_maximo": row["valor_maximo"],
                "obligatoria": row["obligatoria"],
            }
            for row in inputs
        ],
        "results": [
            {
                "id": row["resultado_simulacion_id"],
                "codigo": row["codigo"],
                "nombre": row["nombre"],
                "tipo_resultado": row["tipo_resultado"],
                "unidad": row["unidad"],
                "value": row["value"],
                "formula_sha256": row["formula_sha256"].strip(),
                "formula_validada": row["formula_validada"],
                "version_formula": row["version_formula"],
                "nivel_riesgo": row["nivel_riesgo"],
                "explicacion": row["explicacion"],
                "recomendacion": row["recomendacion"],
            }
            for row in results
        ],
        "baseline_comparison_status": "NOT_CONFIGURED",
        "baseline_comparison": None,
        "disclaimer": _DISCLAIMER,
    }


async def list_simulations(
    session: AsyncSession, user_id: UUID, company_id: UUID, *, page: int, page_size: int
) -> dict[str, object]:
    """Historial propio, más reciente primero. Cada elemento es el snapshot inmutable."""
    await _require_company_and_simulator(session, user_id, company_id)
    total = int(
        await session.scalar(
            text("SELECT count(*) FROM public.simulacion WHERE empresa_id=:company_id"),
            {"company_id": company_id},
        )
        or 0
    )
    ids = (
        (
            await session.execute(
                text(
                    "SELECT simulacion_id FROM public.simulacion WHERE empresa_id=:company_id "
                    "ORDER BY created_at DESC, simulacion_id DESC LIMIT :limit OFFSET :offset"
                ),
                {"company_id": company_id, "limit": page_size, "offset": (page - 1) * page_size},
            )
        )
        .scalars()
        .all()
    )
    items = [
        await get_simulation_detail(session, user_id, company_id, simulation_id)
        for simulation_id in ids
    ]
    return {"items": items, "total": total, "page": page, "page_size": page_size}
