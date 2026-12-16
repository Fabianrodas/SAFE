"""Validate, calculate and persist an immutable simulation in one transaction."""

import json
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation, localcontext
from hashlib import sha256
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError, UnprocessableError
from app.modules.billing.entitlements import enforce_limit, get_entitlements
from app.modules.simulations.catalog import PUBLISHED_FILTER_SQL
from app.modules.simulations.contratacion import (
    TASA_FONDOS_RESERVA,
    TASA_IECE_SECAP,
    TASA_PATRONAL,
    TASA_PERSONAL,
    TASA_UTILIDADES,
    EntradaContratacion,
    calcular_contratacion,
    region_decimo_cuarto,
    sumar_meses,
)
from app.modules.simulations.formulas import (
    SimulationFormulaError,
    compile_formula,
    evaluate_formula,
)
from app.modules.simulations.parameters import (
    HIRING_ENGINE_FORMULAS,
    HIRING_REQUIRED_INPUTS,
    IECE_SECAP_SOURCE,
    IESS_RATES_SOURCE,
    LABOR_CODE_SOURCE,
    RESERVE_FORMULA_CODE,
    RESERVE_MONTHS_FORMULA_CODE,
    RESERVE_SOURCE,
    SBU_FORMULA_CODE,
    get_current_sbu,
    public_parameter,
)

_WHOLE_INPUTS = frozenset(
    {
        "numeroContrataciones",
        "mesesSimular",
        "mesesProductividadPlena",
        "aporteAsumidoEmpresa",
        "decimosAcumulados",
        "inicioEnMeses",
        "mesesTrabajadosAntes",
        "reparteUtilidades",
    }
)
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


def _parameter(code: str, name: str, value: Decimal, unit: str, source: str) -> dict[str, object]:
    return {
        "codigo": code,
        "nombre": name,
        "valor": format(value, "f"),
        "unidad": unit,
        "fuente": source,
        "vigente_desde": None,
        "vigente_hasta": None,
    }


async def _hiring_calculation(
    session: AsyncSession,
    company_id: UUID,
    inputs: dict[str, Decimal],
    current_sbu: dict[str, Any],
) -> tuple[dict[str, Decimal], list[dict[str, object]], dict[str, object]]:
    """Run the monthly calculation; optional inputs the admin retired use the legal default."""
    if not inputs.keys() >= HIRING_REQUIRED_INPUTS:
        raise UnprocessableError(
            "SIMULATION_FORMULA_INVALID",
            "El escenario requiere personas, sueldo y duración para calcular la contratación.",
        )

    def option(code: str, default: int = 0) -> Decimal:
        return inputs.get(code, Decimal(default))

    company = (
        (
            await session.execute(
                text(
                    "SELECT provincia,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date "
                    "AS today FROM public.empresa WHERE empresa_id=:id"
                ),
                {"id": company_id},
            )
        )
        .mappings()
        .one()
    )
    region, region_estimated = region_decimo_cuarto(company["provincia"])
    shares_profit = option("reparteUtilidades") == 1
    result = calcular_contratacion(
        EntradaContratacion(
            personas=int(inputs["numeroContrataciones"]),
            sueldo=inputs["salarioMensual"],
            meses=int(inputs["mesesSimular"]),
            sbu=Decimal(str(current_sbu["valor"])),
            inicio=sumar_meses(company["today"], int(option("inicioEnMeses", 1))),
            region=region,
            region_estimada=region_estimated,
            reclutamiento=option("costoReclutamiento"),
            otros_beneficios=option("otrosBeneficios"),
            ingreso_mensual=option("ingresoAdicionalEsperado"),
            meses_rampa=max(1, int(option("mesesProductividadPlena", 1))),
            aporte_asumido=option("aporteAsumidoEmpresa") == 1,
            decimos_acumulados=option("decimosAcumulados") == 1,
            meses_previos=int(option("mesesTrabajadosAntes")),
            reparte_utilidades=shares_profit,
        )
    )
    reserve_months = Decimal(result["meses_con_fondos"])
    values = {code: result[key] for code, key in HIRING_ENGINE_FORMULAS.items()}
    values[SBU_FORMULA_CODE] = Decimal(str(current_sbu["valor"]))
    values[RESERVE_FORMULA_CODE] = TASA_FONDOS_RESERVA
    values[RESERVE_MONTHS_FORMULA_CODE] = reserve_months
    parameters = [
        public_parameter(current_sbu),
        _parameter(
            "APORTE_PATRONAL_PCT", "Aporte patronal al IESS", TASA_PATRONAL, "%", IESS_RATES_SOURCE
        ),
        _parameter(
            "IECE_SECAP_PCT", "Contribución IECE y SECAP", TASA_IECE_SECAP, "%", IECE_SECAP_SOURCE
        ),
        _parameter(
            "APORTE_PERSONAL_PCT", "Aporte personal al IESS", TASA_PERSONAL, "%", IESS_RATES_SOURCE
        ),
        _parameter(
            RESERVE_FORMULA_CODE,
            "Tasa legal del fondo de reserva",
            TASA_FONDOS_RESERVA,
            "%",
            RESERVE_SOURCE,
        ),
        _parameter(
            RESERVE_MONTHS_FORMULA_CODE,
            "Meses con fondo de reserva aplicables",
            reserve_months,
            "meses",
            RESERVE_SOURCE,
        ),
    ]
    if shares_profit:
        parameters.append(
            _parameter(
                "UTILIDADES_PCT",
                "Participación de los trabajadores en utilidades",
                TASA_UTILIDADES,
                "%",
                LABOR_CODE_SOURCE,
            )
        )
    return values, parameters, result["detalle"]


async def create_simulation(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    scenario_id: UUID,
    inputs: dict[str, Decimal],
    *,
    registro_financiero_base_id: UUID | None = None,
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
    financial_base: dict[str, object] | None = None
    if registro_financiero_base_id is not None:
        base_row = (
            (
                await session.execute(
                    text(
                        "SELECT periodo,version FROM public.registro_financiero "
                        "WHERE registro_financiero_id=:id AND empresa_id=:company_id "
                        "AND estado='VIGENTE' AND cierre_completo "
                        "AND version IS NOT NULL AND version>0 "
                        "AND periodo < date_trunc('month',CURRENT_TIMESTAMP AT TIME ZONE "
                        "'America/Guayaquil')::date"
                    ),
                    {"id": registro_financiero_base_id, "company_id": company_id},
                )
            )
            .mappings()
            .one_or_none()
        )
        if base_row is None:
            raise UnprocessableError(
                "SIMULATION_BASE_RECORD_INVALID",
                "El cierre usado como referencia ya no está vigente o pertenece a otra empresa.",
            )
        financial_base = {
            "periodo": base_row["periodo"],
            "version": base_row["version"],
        }
    try:
        for result in results:
            compile_formula(str(result["formula"]))
    except SimulationFormulaError as exc:
        raise UnprocessableError(
            "SIMULATION_FORMULA_INVALID",
            "La configuración del escenario no pudo calcularse de forma segura.",
        ) from exc

    current_sbu = None
    if scenario["codigo"] == "CONTRATACION_PERSONAL":
        current_sbu = await get_current_sbu(session)
        if current_sbu is None:
            raise UnprocessableError(
                "SIMULATION_PARAMETER_UNAVAILABLE",
                "No hay un salario básico vigente y verificado para calcular este escenario.",
            )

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
        if (
            scenario["codigo"] == "CONTRATACION_PERSONAL"
            and code == "salarioMensual"
            and current_sbu is not None
        ):
            minimum = max(Decimal(str(minimum or 0)), Decimal(str(current_sbu["valor"])))
        maximum = variable["valor_maximo"]
        if code in _WHOLE_INPUTS and value != value.to_integral_value():
            errors[code] = ["whole_number_required"]
            continue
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

    formula_values = dict(normalized)
    parameter_snapshots: list[dict[str, object]] = []
    monthly_detail: dict[str, object] | None = None
    if current_sbu is not None:
        hiring_values, parameter_snapshots, monthly_detail = await _hiring_calculation(
            session, company_id, normalized, current_sbu
        )
        formula_values.update(hiring_values)

    calculated: list[dict[str, object]] = []
    for result in results:
        formula = str(result["formula"])
        try:
            with localcontext() as context:
                context.prec = 50
                value = evaluate_formula(formula, formula_values)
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
                    "escenario_nombre_snapshot,escenario_categoria_snapshot,parametros_snapshot,"
                    "detalle_mensual_snapshot,periodo_base_snapshot,version_base_snapshot) "
                    "VALUES (:id,:company_id,:scenario_id,:user_id,:scenario_code,:scenario_name,"
                    "CAST(:scenario_category AS public.categoria_escenario_enum),"
                    "CAST(:params AS jsonb),CAST(:detail AS jsonb),"
                    ":base_period,:base_version) "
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
                    "params": json.dumps(parameter_snapshots),
                    "detail": json.dumps(monthly_detail) if monthly_detail else None,
                    "base_period": financial_base["periodo"] if financial_base else None,
                    "base_version": financial_base["version"] if financial_base else None,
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
        "parametros_sistema": parameter_snapshots,
        "detalle_mensual": monthly_detail,
        "base_financiera": financial_base,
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
                    "created_at,completed_at,parametros_snapshot,detalle_mensual_snapshot,periodo_base_snapshot,"
                    "version_base_snapshot FROM public.simulacion "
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
        "parametros_sistema": run["parametros_snapshot"],
        "detalle_mensual": run["detalle_mensual_snapshot"],
        "base_financiera": (
            {"periodo": run["periodo_base_snapshot"], "version": run["version_base_snapshot"]}
            if run["periodo_base_snapshot"] is not None
            else None
        ),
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
