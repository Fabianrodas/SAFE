"""Honest accumulation: no partial sums, balances never added, day ratios rescaled."""

from datetime import date
from decimal import Decimal

from app.core.periods import meses_de, sumar_meses
from app.modules.finance.periods import calcular_indicadores, montos, reunir, variacion

CORTE = date(2026, 11, 1)
SALDOS = {"CUENTAS_COBRAR", "CUENTAS_PAGAR"}
INDICADORES = [
    {
        "codigo": codigo,
        "factor": "GESTION",
        "nombre": codigo,
        "unidad": unidad,
        "mejor_si_mayor": False,
        "formula": formula,
        "version_formula": "1",
    }
    for codigo, unidad, formula in (
        ("DIAS", "DIAS", "CUENTAS_COBRAR * 30 / INGRESOS_OPERACIONALES"),
        ("COSTO", "PORCENTAJE", "COSTO_VENTAS / INGRESOS_OPERACIONALES"),
        ("SALDO", "RATIO", "CUENTAS_COBRAR / CUENTAS_PAGAR"),
    )
]


def _cierres(meses: list[date]) -> dict[date, dict[str, Decimal]]:
    return {
        mes: {
            "CUENTAS_COBRAR": Decimal(200),
            "CUENTAS_PAGAR": Decimal(100),
            "INGRESOS_OPERACIONALES": Decimal(100 * (i + 1)),
            "COSTO_VENTAS": Decimal(40 * (i + 1)),
        }
        for i, mes in enumerate(meses)
    }


def test_adds_flows_and_keeps_closing_balance() -> None:
    mat = reunir("MAT", CORTE, _cierres(meses_de("MAT", CORTE)), SALDOS)
    assert mat.faltantes == []
    assert mat.valores["INGRESOS_OPERACIONALES"] == 7800
    assert mat.valores["CUENTAS_COBRAR"] == 200


def test_gap_hides_flows_but_not_balances() -> None:
    cierres = _cierres(meses_de("MAT", CORTE))
    del cierres[date(2026, 3, 1)]
    mat = reunir("MAT", CORTE, cierres, SALDOS)
    assert mat.faltantes == [date(2026, 3, 1)]
    assert "INGRESOS_OPERACIONALES" not in mat.valores
    resultado = calcular_indicadores(mat, [], INDICADORES)
    assert resultado["COSTO"]["estado_calculo"] == "SIN_DATO"
    assert resultado["SALDO"]["valor"] == 2


def test_no_activity_month_counts_as_loaded() -> None:
    cierres = _cierres(meses_de("YTD", CORTE))
    cierres[date(2026, 2, 1)]["INGRESOS_OPERACIONALES"] = Decimal(0)
    assert reunir("YTD", CORTE, cierres, SALDOS).valores["INGRESOS_OPERACIONALES"] == 6400


def test_missing_closing_month_reports_it() -> None:
    mes = reunir("MES", CORTE, {}, SALDOS)
    assert mes.faltantes == [CORTE]
    assert mes.valores == {}


def test_day_based_ratio_uses_every_month_and_percentages_use_totals() -> None:
    iguales = {
        mes: {"CUENTAS_COBRAR": Decimal(200), "INGRESOS_OPERACIONALES": Decimal(100)}
        for mes in meses_de("MAT", CORTE)
    }
    mes = calcular_indicadores(reunir("MES", CORTE, iguales, SALDOS), [], INDICADORES[:1])
    mat = calcular_indicadores(reunir("MAT", CORTE, iguales, SALDOS), [], INDICADORES[:1])
    assert mes["DIAS"]["valor"] == mat["DIAS"]["valor"] == 60


def test_variation_handles_zero_and_negative_previous() -> None:
    assert variacion(Decimal(5), Decimal(0)) == {"variacion": "5", "variacion_porcentual": None}
    assert variacion(Decimal(50), Decimal(-100))["variacion_porcentual"] == "1.500000"
    assert variacion(Decimal(5), None)["variacion"] is None


def test_amounts_are_unavailable_without_every_input() -> None:
    cierres = _cierres(meses_de("MES", CORTE))
    ventana = reunir("MES", CORTE, cierres, SALDOS)
    vacia = reunir("MES", sumar_meses(CORTE, -12), {}, SALDOS)
    filas = {fila["codigo"]: fila for fila in montos(ventana, vacia)}
    assert filas["INGRESOS"]["actual"] == "100"
    assert filas["INGRESOS"]["anterior"] is None
    assert filas["UTILIDAD_NETA"]["actual"] is None
