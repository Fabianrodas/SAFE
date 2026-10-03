"""Small arithmetic-only AST evaluator; scenario formulas are never executed as Python."""

import ast
from decimal import Decimal, DecimalException, localcontext

_MAX_FORMULA_LENGTH = 512
_MAX_AST_NODES = 256
_MAX_AST_DEPTH = 32


class SimulationFormulaError(ValueError):
    """An expression contains unsupported syntax or cannot produce a finite value."""


def _parse_formula(source: str) -> ast.Expression:
    if not source or len(source) > _MAX_FORMULA_LENGTH:
        raise SimulationFormulaError("La fórmula no cumple los límites permitidos.")
    try:
        root = ast.parse(source, mode="eval")
    except (SyntaxError, ValueError, MemoryError, RecursionError) as exc:
        raise SimulationFormulaError("La fórmula tiene sintaxis no permitida.") from exc

    nodes = list(ast.walk(root))
    if len(nodes) > _MAX_AST_NODES:
        raise SimulationFormulaError("La fórmula supera el límite de operaciones.")

    def depth(node: ast.AST, level: int = 1) -> int:
        if level > _MAX_AST_DEPTH:
            raise SimulationFormulaError("La fórmula supera la profundidad permitida.")
        return max((depth(child, level + 1) for child in ast.iter_child_nodes(node)), default=level)

    depth(root)
    if not isinstance(root, ast.Expression):
        raise SimulationFormulaError("La fórmula tiene sintaxis no permitida.")
    return root


def compile_formula(source: str) -> frozenset[str]:
    """Validate the arithmetic grammar and return references without evaluating it."""
    root = _parse_formula(source)
    references: set[str] = set()

    def inspect(node: ast.AST) -> Decimal | None:
        if isinstance(node, ast.Expression):
            return inspect(node.body)
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            value = Decimal(str(node.value))
            if not value.is_finite():
                raise SimulationFormulaError("La fórmula produjo un valor no finito.")
            return value
        if isinstance(node, ast.Name):
            references.add(node.id)
            return None
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            operand = inspect(node.operand)
            if operand is None:
                return None
            return operand if isinstance(node.op, ast.UAdd) else -operand
        if isinstance(node, ast.BinOp) and isinstance(
            node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)
        ):
            left = inspect(node.left)
            right = inspect(node.right)
            if left is None or right is None:
                return None
            if isinstance(node.op, ast.Div) and right == 0:
                raise SimulationFormulaError("La fórmula intenta dividir para cero.")
            try:
                with localcontext() as context:
                    context.prec = 50
                    if isinstance(node.op, ast.Add):
                        return left + right
                    if isinstance(node.op, ast.Sub):
                        return left - right
                    if isinstance(node.op, ast.Mult):
                        return left * right
                    return left / right
            except DecimalException as exc:
                raise SimulationFormulaError("La fórmula no pudo compilarse.") from exc
        raise SimulationFormulaError("La fórmula contiene una operación no permitida.")

    inspect(root)
    return frozenset(references)


def evaluate_formula(source: str, variables: dict[str, Decimal]) -> Decimal:
    root = _parse_formula(source)

    def calculate(node: ast.AST) -> Decimal:
        if isinstance(node, ast.Expression):
            return calculate(node.body)
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            numeric_literal = Decimal(str(node.value))
            if numeric_literal.is_finite():
                return numeric_literal
            raise SimulationFormulaError("La fórmula produjo un valor no finito.")
        if isinstance(node, ast.Name):
            variable_value = variables.get(node.id)
            if variable_value is None or not variable_value.is_finite():
                raise SimulationFormulaError("La fórmula usa una variable no disponible.")
            return variable_value
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            operand = calculate(node.operand)
            return operand if isinstance(node.op, ast.UAdd) else -operand
        if isinstance(node, ast.BinOp) and isinstance(
            node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)
        ):
            left = calculate(node.left)
            right = calculate(node.right)
            if isinstance(node.op, ast.Add):
                result = left + right
            elif isinstance(node.op, ast.Sub):
                result = left - right
            elif isinstance(node.op, ast.Mult):
                result = left * right
            else:
                if right == 0:
                    raise SimulationFormulaError("La fórmula intenta dividir para cero.")
                result = left / right
            if not result.is_finite():
                raise SimulationFormulaError("La fórmula produjo un valor no finito.")
            return result
        raise SimulationFormulaError("La fórmula contiene una operación no permitida.")

    try:
        with localcontext() as context:
            context.prec = 50
            return calculate(root)
    except DecimalException as exc:
        raise SimulationFormulaError("La fórmula no pudo evaluarse con precisión válida.") from exc
