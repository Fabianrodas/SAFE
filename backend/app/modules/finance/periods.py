"""Month, year-to-date and moving-annual views over confirmed monthly closes.

Flows (income, costs, cash flows) add up across months; balances are read at the closing
month. A flow is only reported when every month of the window is loaded: a partial sum would
look like a full year.
"""

from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, localcontext
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import UnprocessableError
from app.core.periods import Vista, inicio_de, meses_de, sumar_meses
from app.modules.finance.comparisons import _discontinuity_reason
from app.modules.finance.drafts import _company_context
from app.modules.finance.indicators import (
    _catalog,
    _resolve_variables,
    evaluate_indicator_formula,
    get_persisted_indicators,
    records_variables,
)

_BALANCE_BLOCKS = ("ACTIVO", "PASIVO", "PATRIMONIO")
_EXPENSES = (
    "COSTO_VENTAS",
    "GASTOS_ADMINISTRACION",
    "GASTOS_VENTAS",
    "OTROS_GASTOS_OPERACIONALES",
    "GASTOS_FINANCIEROS",
    "IMPUESTO_RENTA",
)
_CURRENT_ASSETS = ("EFECTIVO", "CUENTAS_COBRAR", "INVENTARIOS", "OTROS_ACTIVOS_CORRIENTES")
_CURRENT_LIABILITIES = ("CUENTAS_PAGAR", "DEUDA_CORTO_PLAZO", "OTROS_PASIVOS_CORRIENTES")
# Code -> (added concepts, subtracted concepts, whether more is better).
_AMOUNTS: dict[str, tuple[tuple[str, ...], tuple[str, ...], bool]] = {
    "INGRESOS": (("INGRESOS_OPERACIONALES",), (), True),
    "GASTOS": (_EXPENSES, (), False),
    "UTILIDAD_NETA": (("INGRESOS_OPERACIONALES", "OTROS_INGRESOS"), _EXPENSES, True),
    "CAPITAL_TRABAJO": (_CURRENT_ASSETS, _CURRENT_LIABILITIES, True),
    "ACTIVO_TOTAL": (
        (*_CURRENT_ASSETS, "ACTIVO_FIJO_NETO", "OTROS_ACTIVOS_NO_CORRIENTES"),
        (),
        True,
    ),
}


@dataclass(frozen=True)
class Ventana:
    """One side of the comparison, with the values that can be stated honestly."""

    desde: date
    hasta: date
    meses: int
    faltantes: list[date]
    valores: dict[str, Decimal]

    def respuesta(self) -> dict[str, Any]:
        return {
            "desde": self.desde,
            "hasta": self.hasta,
            "disponible": not self.faltantes,
            "meses_faltantes": self.faltantes,
            "valores": {code: str(value) for code, value in sorted(self.valores.items())},
        }


def reunir(
    vista: Vista,
    corte: date,
    cierres: Mapping[date, Mapping[str, Decimal]],
    saldos: Collection[str],
) -> Ventana:
    """Add the flows of the window and keep the balances of its closing month."""
    meses = meses_de(vista, corte)
    faltantes = [mes for mes in meses if mes not in cierres]
    valores = {code: value for code, value in cierres.get(corte, {}).items() if code in saldos}
    if not faltantes:
        for code in cierres[corte]:
            if code not in saldos and all(code in cierres[mes] for mes in meses):
                valores[code] = sum((cierres[mes][code] for mes in meses), Decimal(0))
    return Ventana(inicio_de(vista, corte), corte, len(meses), faltantes, valores)


def variacion(actual: Decimal | None, anterior: Decimal | None) -> dict[str, str | None]:
    """Difference, and its share of the previous value when that value is not zero."""
    if actual is None or anterior is None:
        return {"variacion": None, "variacion_porcentual": None}
    diferencia = actual - anterior
    with localcontext() as contexto:
        contexto.prec = 28
        porcentaje = (
            (diferencia / abs(anterior)).quantize(Decimal("0.000001")) if anterior != 0 else None
        )
    return {
        "variacion": str(diferencia),
        "variacion_porcentual": str(porcentaje) if porcentaje is not None else None,
    }


def _monto(code: str, valores: Mapping[str, Decimal]) -> Decimal | None:
    suman, restan, _ = _AMOUNTS[code]
    if any(concept not in valores for concept in (*suman, *restan)):
        return None
    return sum((valores[c] for c in suman), Decimal(0)) - sum(
        (valores[c] for c in restan), Decimal(0)
    )


def montos(actual: Ventana, referencia: Ventana) -> list[dict[str, Any]]:
    filas = []
    for code, (_, _, mejor_si_mayor) in _AMOUNTS.items():
        a, b = _monto(code, actual.valores), _monto(code, referencia.valores)
        filas.append(
            {
                "codigo": code,
                "mejor_si_mayor": mejor_si_mayor,
                "actual": str(a) if a is not None else None,
                "anterior": str(b) if b is not None else None,
                **variacion(a, b),
            }
        )
    return filas


def calcular_indicadores(
    ventana: Ventana,
    magnitudes: Sequence[Mapping[Any, Any]],
    indicadores: Sequence[Mapping[Any, Any]],
) -> dict[str, dict[str, Any]]:
    """Apply the current formulas to the gathered values; never average monthly ratios."""
    variables, _ = _resolve_variables(ventana.valores, magnitudes)
    resultado = {}
    for indicador in indicadores:
        valor, estado = evaluate_indicator_formula(str(indicador["formula"]), variables)
        if valor is not None and indicador["unidad"] == "DIAS":
            # Day-based formulas assume one month of flow (balance * 30 / monthly income).
            valor *= ventana.meses
        resultado[str(indicador["codigo"])] = {
            **{
                key: indicador[key]
                for key in ("codigo", "factor", "nombre", "unidad", "mejor_si_mayor", "formula")
            },
            "version_formula": indicador["version_formula"],
            "valor": valor,
            "estado_calculo": estado,
        }
    return resultado


def comparar_indicadores(
    actuales: Mapping[str, Mapping[str, Any]],
    anteriores: Mapping[str, Mapping[str, Any]],
    *,
    guardados: bool,
) -> list[dict[str, Any]]:
    filas = []
    for code, actual in actuales.items():
        anterior = anteriores.get(code)
        motivo = (
            _discontinuity_reason(dict(anterior), dict(actual))
            if guardados and anterior is not None
            else None
        )
        valor = actual["valor"]
        previo = anterior["valor"] if anterior is not None else None
        filas.append(
            {
                **{
                    key: actual[key]
                    for key in (
                        "codigo",
                        "factor",
                        "nombre",
                        "unidad",
                        "mejor_si_mayor",
                        "formula",
                        "version_formula",
                    )
                },
                "actual": valor,
                "estado_actual": actual["estado_calculo"],
                "anterior": previo,
                "estado_anterior": anterior["estado_calculo"] if anterior else "SIN_DATO",
                "comparable": motivo is None,
                "motivo_no_comparable": motivo,
                **(
                    variacion(valor, previo)
                    if motivo is None
                    else {"variacion": None, "variacion_porcentual": None}
                ),
            }
        )
    return filas


async def get_financial_period_view(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    vista: Vista,
    corte: date,
    referencia: date | None = None,
) -> dict[str, Any]:
    """Compare the window ending at `corte` with the same window one year earlier."""
    referencia = referencia or sumar_meses(corte, -12)
    if corte.day != 1 or referencia.day != 1:
        raise UnprocessableError(
            "FINANCIAL_PERIOD_INVALID", "El periodo debe ser el primer día del mes."
        )
    company = await _company_context(session, user_id, company_id)
    meses = sorted({*meses_de(vista, corte), *meses_de(vista, referencia)})
    records = {
        row["periodo"]: row
        for row in (
            await session.execute(
                text(
                    "SELECT DISTINCT ON (periodo) registro_financiero_id,periodo,"
                    "cluster_id_snapshot FROM public.registro_financiero "
                    "WHERE empresa_id=:company_id AND estado='VIGENTE' AND cierre_completo "
                    "AND periodo=ANY(:meses) AND periodo < date_trunc('month',"
                    "CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date "
                    "ORDER BY periodo,version DESC"
                ),
                {"company_id": company_id, "meses": meses},
            )
        ).mappings()
    }
    by_id = await records_variables(
        session, [row["registro_financiero_id"] for row in records.values()]
    )
    cierres = {periodo: by_id[row["registro_financiero_id"]] for periodo, row in records.items()}
    saldos = set(
        (
            await session.scalars(
                text(
                    "SELECT codigo FROM public.concepto_financiero "
                    "WHERE bloque::text=ANY(:bloques) OR codigo='NUMERO_EMPLEADOS_PERIODO'"
                ),
                {"bloques": list(_BALANCE_BLOCKS)},
            )
        ).all()
    )
    lado_actual = reunir(vista, corte, cierres, saldos)
    lado_referencia = reunir(vista, referencia, cierres, saldos)

    if vista == "MES":
        guardados = []
        for periodo in (corte, referencia):
            row = records.get(periodo)
            items: list[dict[str, Any]] = (
                await get_persisted_indicators(session, row["registro_financiero_id"])
                if row is not None
                else []
            )
            guardados.append({str(item["codigo"]): item for item in items})
        indicadores = comparar_indicadores(guardados[0], guardados[1], guardados=True)
    else:
        cierre = records.get(corte)
        magnitudes, catalogo = await _catalog(
            session, cierre["cluster_id_snapshot"] if cierre is not None else company["cluster_id"]
        )
        indicadores = comparar_indicadores(
            calcular_indicadores(lado_actual, magnitudes, catalogo),
            calcular_indicadores(lado_referencia, magnitudes, catalogo),
            guardados=False,
        )
    return {
        "vista": vista,
        "actual": lado_actual.respuesta(),
        "referencia": lado_referencia.respuesta(),
        "montos": montos(lado_actual, lado_referencia),
        "indicadores": indicadores,
    }
