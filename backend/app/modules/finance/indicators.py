"""Safe evaluator and persistence helpers for configured financial indicators."""

from __future__ import annotations

import json
import re
from collections.abc import Mapping, Sequence
from decimal import Decimal, DecimalException, localcontext
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession


class FormulaSyntaxError(ValueError):
    """A configured formula is outside the supported financial grammar."""


TOKEN_PATTERN = re.compile(
    r"(?P<number>(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+))"
    r"|(?P<identifier>[A-Z][A-Z0-9_]*)"
    r"|(?P<operator>[()+\-*/])"
    r"|(?P<space>\s+)"
)
MAX_FORMULA_LENGTH = 512
MAX_FORMULA_TOKENS = 256
MAX_PARENTHESIS_DEPTH = 32
MAX_RESULT_ABS = Decimal("999999999999.999999")
RESULT_QUANTUM = Decimal("0.000001")
_RECORD_COLUMNS = {
    "EFECTIVO": "efectivo_equivalentes",
    "CUENTAS_COBRAR": "cuentas_por_cobrar",
    "INVENTARIOS": "inventarios",
    "OTROS_ACTIVOS_CORRIENTES": "otros_activos_corrientes",
    "ACTIVO_FIJO_NETO": "activo_fijo_neto",
    "OTROS_ACTIVOS_NO_CORRIENTES": "otros_activos_no_corrientes",
    "CUENTAS_PAGAR": "cuentas_por_pagar",
    "DEUDA_CORTO_PLAZO": "deuda_corto_plazo",
    "OTROS_PASIVOS_CORRIENTES": "otros_pasivos_corrientes",
    "DEUDA_LARGO_PLAZO": "deuda_largo_plazo",
    "OTROS_PASIVOS_NO_CORRIENTES": "otros_pasivos_no_corrientes",
    "CAPITAL_SOCIAL": "capital_social",
    "RESULTADOS_ACUMULADOS": "resultados_acumulados",
    "INGRESOS_OPERACIONALES": "ingresos_operacionales",
    "OTROS_INGRESOS": "otros_ingresos",
    "COSTO_VENTAS": "costo_ventas",
    "GASTOS_ADMINISTRACION": "gastos_administracion",
    "GASTOS_VENTAS": "gastos_ventas",
    "OTROS_GASTOS_OPERACIONALES": "otros_gastos_operacionales",
    "GASTOS_FINANCIEROS": "gastos_financieros",
    "IMPUESTO_RENTA": "impuesto_renta",
    "FLUJO_OPERACION": "flujo_operacion",
    "FLUJO_INVERSION": "flujo_inversion",
    "FLUJO_FINANCIAMIENTO": "flujo_financiamiento",
    "COMPRAS_PERIODO": "compras_periodo",
}
FINANCIAL_INPUT_CODES = frozenset(_RECORD_COLUMNS)

type CalculationStatus = Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]


def _tokens(expression: str) -> list[tuple[str, str]]:
    if not expression or len(expression) > MAX_FORMULA_LENGTH:
        raise FormulaSyntaxError("Formula length is outside the allowed range")
    result: list[tuple[str, str]] = []
    cursor = 0
    while cursor < len(expression):
        match = TOKEN_PATTERN.match(expression, cursor)
        if match is None:
            raise FormulaSyntaxError("Unsupported character in formula")
        kind = match.lastgroup
        value = match.group()
        cursor = match.end()
        if kind != "space":
            if kind is None:
                raise FormulaSyntaxError("Invalid formula token")
            result.append((kind, value))
            if len(result) > MAX_FORMULA_TOKENS:
                raise FormulaSyntaxError("Formula contains too many tokens")
    return result


class _Parser:
    def __init__(self, tokens: Sequence[tuple[str, str]]) -> None:
        self.tokens = tokens
        self.position = 0
        self.parenthesis_depth = 0

    def _peek(self, value: str | None = None) -> tuple[str, str] | None:
        if self.position >= len(self.tokens):
            return None
        token = self.tokens[self.position]
        return token if value is None or token[1] == value else None

    def _take(self) -> tuple[str, str]:
        token = self._peek()
        if token is None:
            raise FormulaSyntaxError("Formula ended unexpectedly")
        self.position += 1
        return token

    def parse(self) -> tuple[Any, ...]:
        node = self._expression()
        if self.position != len(self.tokens):
            raise FormulaSyntaxError("Unexpected token after formula")
        return node

    def _expression(self) -> tuple[Any, ...]:
        node = self._term()
        while self._peek("+") or self._peek("-"):
            operator = self._take()[1]
            node = ("binary", operator, node, self._term())
        return node

    def _term(self) -> tuple[Any, ...]:
        node = self._unary()
        while self._peek("*") or self._peek("/"):
            operator = self._take()[1]
            node = ("binary", operator, node, self._unary())
        return node

    def _unary(self) -> tuple[Any, ...]:
        if self._peek("+") or self._peek("-"):
            return ("unary", self._take()[1], self._unary())
        return self._primary()

    def _primary(self) -> tuple[Any, ...]:
        token = self._take()
        kind, value = token
        if kind == "number":
            try:
                return ("number", Decimal(value))
            except DecimalException as exc:
                raise FormulaSyntaxError("Invalid number in formula") from exc
        if kind == "identifier":
            return ("variable", value)
        if value == "(":
            self.parenthesis_depth += 1
            if self.parenthesis_depth > MAX_PARENTHESIS_DEPTH:
                raise FormulaSyntaxError("Formula is nested too deeply")
            node = self._expression()
            if not self._peek(")"):
                raise FormulaSyntaxError("Unclosed parenthesis")
            self._take()
            self.parenthesis_depth -= 1
            return node
        raise FormulaSyntaxError("Expected a number, variable or parenthesis")


def _evaluate(node: tuple[Any, ...], variables: Mapping[str, Decimal]) -> Decimal | None:
    kind = node[0]
    if kind == "number":
        number = node[1]
        return number if isinstance(number, Decimal) else None
    if kind == "variable":
        return variables.get(node[1])
    if kind == "unary":
        value = _evaluate(node[2], variables)
        if value is None:
            return None
        return value if node[1] == "+" else -value
    left = _evaluate(node[2], variables)
    right = _evaluate(node[3], variables)
    if left is None or right is None:
        return None
    if node[1] == "/" and right == 0:
        return None
    try:
        with localcontext() as context:
            context.prec = 36
            match node[1]:
                case "+":
                    value = left + right
                case "-":
                    value = left - right
                case "*":
                    value = left * right
                case "/":
                    value = left / right
                case _:
                    raise FormulaSyntaxError("Unsupported operator")
    except DecimalException:
        return None
    return value if value.is_finite() else None


def _formula_variables(node: tuple[Any, ...]) -> set[str]:
    kind = node[0]
    if kind == "variable":
        return {str(node[1])}
    if kind == "unary":
        return _formula_variables(node[2])
    if kind == "binary":
        return _formula_variables(node[2]) | _formula_variables(node[3])
    return set()


def _unavailable_status(
    node: tuple[Any, ...], variables: Mapping[str, Decimal]
) -> Literal["SIN_DATO", "NO_INTERPRETABLE"] | None:
    kind = node[0]
    if kind == "variable":
        return "SIN_DATO" if node[1] not in variables else None
    if kind == "unary":
        return _unavailable_status(node[2], variables)
    if kind == "binary":
        if node[1] == "/":
            denominator_status = _unavailable_status(node[3], variables)
            if denominator_status == "NO_INTERPRETABLE":
                return denominator_status
            denominator = _evaluate(node[3], variables)
            if denominator == 0:
                return "NO_INTERPRETABLE"
        left = _unavailable_status(node[2], variables)
        if left is not None:
            return left
        right = _unavailable_status(node[3], variables)
        if right is not None:
            return right
    return None


def evaluate_formula_with_status(
    expression: str, variables: Mapping[str, Decimal]
) -> tuple[Decimal | None, CalculationStatus]:
    """Return a measured value or an explicit missing/uninterpretable status."""
    tree = _Parser(_tokens(expression)).parse()
    value = _evaluate(tree, variables)
    if value is None:
        return None, _unavailable_status(tree, variables) or "NO_INTERPRETABLE"
    if not value.is_finite() or abs(value) > MAX_RESULT_ABS:
        return None, "NO_INTERPRETABLE"
    try:
        return value.quantize(RESULT_QUANTUM), "CALCULADO"
    except DecimalException:
        return None, "NO_INTERPRETABLE"


def _nonpositive_equity_denominator(
    node: tuple[Any, ...], variables: Mapping[str, Decimal]
) -> bool:
    if node[0] != "binary":
        return node[0] == "unary" and _nonpositive_equity_denominator(node[2], variables)
    if node[1] == "/" and "PATRIMONIO" in _formula_variables(node[3]):
        denominator = _evaluate(node[3], variables)
        if denominator is not None and denominator <= 0:
            return True
    return _nonpositive_equity_denominator(node[2], variables) or _nonpositive_equity_denominator(
        node[3], variables
    )


def evaluate_indicator_formula(
    expression: str, variables: Mapping[str, Decimal]
) -> tuple[Decimal | None, CalculationStatus]:
    """Keep equity-based ratios from implying health when book equity is zero or negative."""
    tree = _Parser(_tokens(expression)).parse()
    if _nonpositive_equity_denominator(tree, variables):
        return None, "NO_INTERPRETABLE"
    return evaluate_formula_with_status(expression, variables)


def compile_financial_formula(expression: str) -> frozenset[str]:
    """Parse the safe financial grammar and return its identifier references.

    This deliberately does not evaluate or dynamically execute the expression.
    Admin publication can validate syntax and bind references separately from
    runtime data values.
    """
    tree = _Parser(_tokens(expression)).parse()
    return frozenset(_formula_variables(tree))


def evaluate_formula(expression: str, variables: Mapping[str, Decimal]) -> Decimal | None:
    """Evaluate the financial grammar without dynamic code execution.

    Missing variables, division by zero, and non-finite arithmetic are explicitly
    unavailable. The database stores at most six fractional digits.
    """
    return evaluate_formula_with_status(expression, variables)[0]


async def _record_variables(session: AsyncSession, record_id: UUID) -> dict[str, Decimal]:
    row = (
        (
            await session.execute(
                text(
                    "SELECT efectivo_equivalentes,cuentas_por_cobrar,inventarios,"
                    "otros_activos_corrientes,activo_fijo_neto,otros_activos_no_corrientes,"
                    "cuentas_por_pagar,deuda_corto_plazo,otros_pasivos_corrientes,deuda_largo_plazo,"
                    "otros_pasivos_no_corrientes,capital_social,resultados_acumulados,"
                    "ingresos_operacionales,otros_ingresos,costo_ventas,gastos_administracion,"
                    "gastos_ventas,otros_gastos_operacionales,gastos_financieros,impuesto_renta,"
                    "flujo_operacion,flujo_inversion,flujo_financiamiento,compras_periodo "
                    "FROM public.registro_financiero WHERE registro_financiero_id=:record_id"
                ),
                {"record_id": record_id},
            )
        )
        .mappings()
        .one()
    )
    values = {
        code: Decimal(str(row[column]))
        for code, column in _RECORD_COLUMNS.items()
        if row[column] is not None
    }
    extra_rows = (
        await session.execute(
            text(
                "SELECT concept.codigo,value.valor_numerico "
                "FROM public.valor_financiero value "
                "JOIN public.concepto_financiero concept USING (concepto_financiero_id) "
                "WHERE value.registro_financiero_id=:record_id"
            ),
            {"record_id": record_id},
        )
    ).mappings()
    values.update(
        {str(item["codigo"]): Decimal(str(item["valor_numerico"])) for item in extra_rows}
    )
    return values


def _select_applicable_magnitudes(
    magnitudes: Sequence[Mapping[Any, Any]], cluster_id: UUID | None
) -> list[Mapping[Any, Any]]:
    """Keep one definition per code, preferring the matching cluster override."""
    selected: dict[str, Mapping[Any, Any]] = {}
    for magnitude in magnitudes:
        code = str(magnitude["codigo"])
        current = selected.get(code)
        if current is None:
            selected[code] = magnitude
            continue
        candidate_specific = magnitude["cluster_id"] == cluster_id
        current_specific = current["cluster_id"] == cluster_id
        candidate_version = tuple(
            int(part) for part in re.findall(r"\d+", str(magnitude["version"]))
        )
        current_version = tuple(int(part) for part in re.findall(r"\d+", str(current["version"])))
        if (candidate_specific, candidate_version) > (current_specific, current_version):
            selected[code] = magnitude
    return [selected[code] for code in sorted(selected)]


def _select_applicable_indicators(
    indicators: Sequence[Mapping[Any, Any]],
    assignments: Sequence[Mapping[Any, Any]],
    cluster_id: UUID,
) -> list[Mapping[Any, Any]]:
    """Apply an exact sector override, falling back to the global catalog."""
    by_indicator_and_cluster = {
        (str(row["indicador_id"]), str(row["cluster_id"])): row for row in assignments
    }
    applicable: list[dict[str, Any]] = []
    for indicator in indicators:
        if not bool(indicator["formula_validada"]):
            continue
        assignment = by_indicator_and_cluster.get((str(indicator["indicador_id"]), str(cluster_id)))
        active = bool(assignment["activo"]) if assignment is not None else bool(indicator["activo"])
        if not active:
            continue
        row = dict(indicator)
        row["es_principal"] = bool(assignment["es_principal"]) if assignment is not None else False
        applicable.append(row)
    return sorted(applicable, key=lambda row: (str(row["factor"]), str(row["codigo"])))


async def _catalog(
    session: AsyncSession, cluster_id: UUID
) -> tuple[list[Mapping[Any, Any]], list[Mapping[Any, Any]]]:
    magnitudes = (
        (
            await session.execute(
                text(
                    "SELECT codigo,expresion,version,cluster_id FROM public.magnitud_derivada "
                    "WHERE activo AND formula_validada "
                    "AND (cluster_id IS NULL OR cluster_id=:cluster_id) "
                    "ORDER BY (cluster_id IS NOT NULL),codigo,version"
                ),
                {"cluster_id": cluster_id},
            )
        )
        .mappings()
        .all()
    )
    indicators = (
        (
            await session.execute(
                text(
                    "SELECT indicador_id,codigo,factor::text AS factor,nombre,formula,unidad,"
                    "descripcion,version_formula,umbral_bueno,umbral_regular,mejor_si_mayor,"
                    "activo,formula_validada "
                    "FROM public.indicador WHERE formula_validada ORDER BY factor,codigo"
                )
            )
        )
        .mappings()
        .all()
    )
    assignments = (
        (
            await session.execute(
                text(
                    "SELECT indicador_id,cluster_id,es_principal,activo "
                    "FROM public.cluster_indicador"
                )
            )
        )
        .mappings()
        .all()
    )
    return (
        _select_applicable_magnitudes(magnitudes, cluster_id),
        _select_applicable_indicators(indicators, assignments, cluster_id),
    )


def _resolve_variables(
    base: Mapping[str, Decimal], magnitudes: Sequence[Mapping[Any, Any]]
) -> tuple[dict[str, Decimal], list[dict[str, str]]]:
    values = dict(base)
    pending = list(magnitudes)
    snapshots = [
        {
            "codigo": str(magnitude["codigo"]),
            "version": str(magnitude["version"]),
            "expresion": str(magnitude["expresion"]),
        }
        for magnitude in magnitudes
    ]
    while pending:
        progress = False
        for magnitude in pending[:]:
            expression = str(magnitude["expresion"])
            try:
                value = evaluate_formula(expression, values)
            except FormulaSyntaxError:
                raise
            if value is not None:
                code = str(magnitude["codigo"])
                if code not in values:
                    values[code] = value
                pending.remove(magnitude)
                progress = True
        if not progress:
            # A derived expression with missing inputs remains unavailable; do
            # not guess zero or loop forever on cyclic definitions.
            break
    return values, snapshots


def _traffic_light(value: Decimal | None, indicator: Mapping[Any, Any]) -> str | None:
    if value is None:
        return "NO_DISPONIBLE"
    good = indicator["umbral_bueno"]
    regular = indicator["umbral_regular"]
    direction = indicator["mejor_si_mayor"]
    if good is None or regular is None or direction is None:
        return None
    good = Decimal(str(good))
    regular = Decimal(str(regular))
    if direction:
        return "VERDE" if value >= good else "AMARILLO" if value >= regular else "ROJO"
    return "VERDE" if value <= good else "AMARILLO" if value <= regular else "ROJO"


async def calculate_and_persist_indicators(
    session: AsyncSession, record_id: UUID, cluster_id: UUID
) -> list[dict[str, object]]:
    """Persist a formula/version snapshot per validated indicator atomically."""
    existing = (
        (
            await session.execute(
                text(
                    "SELECT result.resultado_indicador_id,result.registro_financiero_id,"
                    "indicator.codigo,"
                    "indicator.factor::text AS factor,"
                    "indicator.nombre,indicator.unidad,result.valor,"
                    "result.semaforo::text AS semaforo,"
                    "result.version_formula,result.formula_snapshot,result.magnitudes_snapshot "
                    "FROM public.resultado_indicador result "
                    "JOIN public.indicador indicator USING (indicador_id) "
                    "WHERE result.registro_financiero_id=:record_id "
                    "ORDER BY indicator.factor,indicator.codigo"
                ),
                {"record_id": record_id},
            )
        )
        .mappings()
        .all()
    )
    if existing:
        return await get_persisted_indicators(session, record_id)

    base = await _record_variables(session, record_id)
    magnitudes, indicators = await _catalog(session, cluster_id)
    variables, derived_snapshot = _resolve_variables(base, magnitudes)
    period = await session.scalar(
        text(
            "SELECT periodo FROM public.registro_financiero WHERE registro_financiero_id=:record_id"
        ),
        {"record_id": record_id},
    )
    results: list[dict[str, object]] = []
    for indicator in indicators:
        expression = str(indicator["formula"])
        value, calculation_status = evaluate_indicator_formula(expression, variables)
        semaforo = _traffic_light(value, indicator)
        result_id = await session.scalar(
            text(
                "INSERT INTO public.resultado_indicador "
                "(registro_financiero_id,indicador_id,valor,semaforo,interpretacion,version_formula,"
                "formula_snapshot,magnitudes_snapshot,estado_calculo,factor_snapshot,nombre_snapshot,"
                "descripcion_snapshot,unidad_snapshot,umbral_bueno_snapshot,"
                "umbral_regular_snapshot,mejor_si_mayor_snapshot,metadata_snapshot_completa) "
                "VALUES (:record_id,:indicator_id,:value,CAST(:semaforo AS public.semaforo_enum),"
                ":interpretacion,:version,:formula,CAST(:magnitudes AS jsonb),:calculation_status,"
                ":factor,:name,:description,:unit,:good,:regular,:direction,true) "
                "RETURNING resultado_indicador_id"
            ),
            {
                "record_id": record_id,
                "indicator_id": indicator["indicador_id"],
                "value": value,
                "semaforo": semaforo,
                "interpretacion": indicator["nombre"],
                "version": indicator["version_formula"],
                "formula": expression,
                "magnitudes": json.dumps(derived_snapshot),
                "factor": indicator["factor"],
                "name": indicator["nombre"],
                "description": indicator["descripcion"],
                "unit": indicator["unidad"],
                "good": indicator["umbral_bueno"],
                "regular": indicator["umbral_regular"],
                "direction": indicator["mejor_si_mayor"],
                "calculation_status": calculation_status,
            },
        )
        results.append(
            {
                "id": str(result_id),
                "registro_financiero_id": str(record_id),
                "codigo": str(indicator["codigo"]),
                "factor": str(indicator["factor"]),
                "nombre": str(indicator["nombre"]),
                "descripcion": indicator["descripcion"],
                "unidad": indicator["unidad"],
                "valor": value,
                "semaforo": semaforo,
                "estado_calculo": calculation_status,
                "version_formula": str(indicator["version_formula"]),
                "formula": expression,
                "magnitudes": derived_snapshot,
                "metadata_snapshot_completa": True,
                "fecha_corte": period.isoformat() if period is not None else None,
                **_thresholds(indicator),
            }
        )
    return results


def _thresholds(row: Mapping[Any, Any]) -> dict[str, object]:
    return {
        "umbral_bueno": row["umbral_bueno"],
        "umbral_regular": row["umbral_regular"],
        "mejor_si_mayor": row["mejor_si_mayor"],
    }


def _result_response(row: RowMapping) -> dict[str, object]:
    return {
        "id": str(row["resultado_indicador_id"]),
        "registro_financiero_id": str(row["registro_financiero_id"]),
        "codigo": str(row["codigo"]),
        "factor": str(row["factor"]),
        "nombre": str(row["nombre"]),
        "unidad": row["unidad"],
        "descripcion": row["descripcion"],
        "valor": row["valor"],
        "semaforo": str(row["semaforo"]),
        "estado_calculo": str(row["estado_calculo"]),
        "version_formula": str(row["version_formula"]),
        "formula": str(row["formula_snapshot"]),
        "magnitudes": row["magnitudes_snapshot"],
        "metadata_snapshot_completa": bool(row["metadata_snapshot_completa"]),
        "fecha_corte": row["fecha_corte"].isoformat() if row["fecha_corte"] is not None else None,
        **_thresholds(row),
    }


async def get_persisted_indicators(
    session: AsyncSession, record_id: UUID
) -> list[dict[str, object]]:
    rows = (
        await session.execute(
            text(
                "SELECT result.resultado_indicador_id,result.registro_financiero_id,"
                "indicator.codigo,"
                "COALESCE(result.factor_snapshot,indicator.factor::text) AS factor,"
                "COALESCE(result.nombre_snapshot,indicator.nombre) AS nombre,"
                "CASE WHEN result.metadata_snapshot_completa THEN result.descripcion_snapshot "
                "ELSE indicator.descripcion END AS descripcion,"
                "CASE WHEN result.metadata_snapshot_completa THEN result.unidad_snapshot "
                "ELSE indicator.unidad END AS unidad,result.valor,"
                "result.semaforo::text AS semaforo,"
                "result.estado_calculo,result.version_formula,result.formula_snapshot,"
                "result.magnitudes_snapshot,result.metadata_snapshot_completa,"
                "record.periodo AS fecha_corte,"
                "CASE WHEN result.metadata_snapshot_completa THEN "
                "result.umbral_bueno_snapshot END "
                "AS umbral_bueno,"
                "CASE WHEN result.metadata_snapshot_completa THEN "
                "result.umbral_regular_snapshot END "
                "AS umbral_regular,"
                "CASE WHEN result.metadata_snapshot_completa THEN "
                "result.mejor_si_mayor_snapshot END "
                "AS mejor_si_mayor "
                "FROM public.resultado_indicador result "
                "JOIN public.indicador indicator USING (indicador_id) "
                "JOIN public.registro_financiero record USING (registro_financiero_id) "
                "WHERE result.registro_financiero_id=:record_id "
                "ORDER BY indicator.factor,indicator.codigo"
            ),
            {"record_id": record_id},
        )
    ).mappings()
    return [_result_response(row) for row in rows]
