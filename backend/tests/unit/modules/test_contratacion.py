"""Cálculo mensual de contratación: valores de control del diseño e invariantes."""

from dataclasses import replace
from datetime import date
from decimal import Decimal
from itertools import product

import pytest

from app.core.ruc import PROVINCES
from app.modules.simulations.contratacion import (
    EntradaContratacion,
    calcular_contratacion,
    region_decimo_cuarto,
)

BASE = EntradaContratacion(
    personas=1,
    sueldo=Decimal(482),
    meses=24,
    sbu=Decimal(482),
    inicio=date(2027, 1, 1),
    region="SIERRA",
)


def _rubros(resultado: dict) -> dict[str, list[Decimal]]:
    return {
        r["codigo"]: [*map(Decimal, r["por_anio"]), Decimal(r["total"])]
        for r in resultado["detalle"]["rubros"]
    }


def _pagos(resultado: dict, codigo: str) -> dict[str, Decimal]:
    return {
        mes["periodo"][:7]: Decimal(c["valor"])
        for mes in resultado["detalle"]["calendario"]
        for c in mes["conceptos"]
        if c["codigo"] == codigo
    }


@pytest.mark.parametrize(
    ("asumido", "anios", "fondos", "total"),
    [
        (False, ["7450.76", "7932.56"], "481.81", "15383.32"),
        (True, ["8042.90", "8570.23"], "527.34", "16613.13"),
    ],
)
def test_control_values(asumido: bool, anios: list[str], fondos: str, total: str) -> None:
    resultado = calcular_contratacion(replace(BASE, aporte_asumido=asumido))
    assert resultado["detalle"]["total_por_anio"] == anios
    assert _rubros(resultado)["FONDOS_RESERVA"] == [0, Decimal(fondos), Decimal(fondos)]
    assert resultado["costo_total"] == Decimal(total)


@pytest.mark.parametrize(("meses", "con_fondos"), [(12, 0), (13, 1), (24, 12), (36, 24)])
def test_reserve_fund_starts_in_month_thirteen(meses: int, con_fondos: int) -> None:
    resultado = calcular_contratacion(replace(BASE, meses=meses))
    assert resultado["meses_con_fondos"] == con_fondos
    assert len(_pagos(resultado, "FONDOS_RESERVA")) == con_fondos
    assert "FONDOS_RESERVA" in _rubros(resultado)


@pytest.mark.parametrize(("previos", "inicio"), [(0, 13), (8, 5), (12, 1), (40, 1)])
def test_previous_service_advances_the_reserve_fund(previos: int, inicio: int) -> None:
    resultado = calcular_contratacion(replace(BASE, meses_previos=previos))
    assert resultado["detalle"]["mes_inicio_fondos"] == inicio
    assert resultado["meses_con_fondos"] == 24 - inicio + 1


def test_accumulated_bonuses_are_paid_on_their_legal_month() -> None:
    sierra = calcular_contratacion(replace(BASE, decimos_acumulados=True))
    costa = calcular_contratacion(replace(BASE, decimos_acumulados=True, region="COSTA"))
    # enero-noviembre = 11 doceavos; luego un periodo diciembre-noviembre completo.
    assert _pagos(sierra, "DECIMO_TERCERO") == {
        "2027-12": Decimal("441.83"),
        "2028-12": Decimal("482.00"),
    }
    assert _pagos(sierra, "DECIMO_CUARTO") == {
        "2027-08": Decimal("281.17"),
        "2028-08": Decimal("482.00"),
    }
    assert _pagos(costa, "DECIMO_CUARTO") == {
        "2027-03": Decimal("80.33"),
        "2028-03": Decimal("482.00"),
    }
    assert sierra["costo_total"] == calcular_contratacion(BASE)["costo_total"]


def test_iess_is_paid_the_following_month_and_the_last_one_stays_pending() -> None:
    resultado = calcular_contratacion(BASE)
    primero, segundo = resultado["detalle"]["calendario"][:2]
    assert "APORTE_PATRONAL" not in {c["codigo"] for c in primero["conceptos"]}
    assert "APORTE_PERSONAL_DESCONTADO" in {c["codigo"] for c in segundo["conceptos"]}
    # 21,60 % de 482: patronal, IECE/SECAP y personal del último mes.
    pendiente = Decimal(resultado["detalle"]["queda_por_pagar"])
    assert abs(pendiente - Decimal("104.11")) <= Decimal("0.02")


def test_profit_sharing_uses_calendar_years_and_is_paid_in_april() -> None:
    entrada = replace(BASE, ingreso_mensual=Decimal(1500), reparte_utilidades=True)
    resultado = calcular_contratacion(entrada)
    assert _rubros(resultado)["UTILIDADES"][0] == Decimal("1582.39")  # 15 % de 10.549,24
    assert _pagos(resultado, "UTILIDADES") == {"2028-04": Decimal("1582.39")}
    assert "UTILIDADES" not in _rubros(
        calcular_contratacion(replace(BASE, reparte_utilidades=True))
    )


def test_recovery_month_requires_staying_covered_until_the_end() -> None:
    assert calcular_contratacion(BASE)["detalle"]["mes_recuperacion"] is None
    entrada = replace(
        BASE, ingreso_mensual=Decimal(1000), reclutamiento=Decimal(1000), meses_rampa=1
    )
    # Deja 379,10 al mes: 1.000 se recupera en el tercero.
    assert calcular_contratacion(entrada)["detalle"]["mes_recuperacion"] == 3


def test_worker_receives_different_net_by_contribution_choice() -> None:
    descontado = calcular_contratacion(BASE)["detalle"]["colaborador"]
    asumido = calcular_contratacion(replace(BASE, aporte_asumido=True, decimos_acumulados=True))
    assert (descontado["descuento_iess"], descontado["recibe_al_inicio"]) == ("45.55", "516.78")
    assert asumido["detalle"]["colaborador"]["recibe_al_inicio"] == "482.00"


def test_payments_pending_and_concepts_always_add_up() -> None:
    for asumido, acumulados, region, meses, inicio, previos in product(
        (False, True), (False, True), ("COSTA", "SIERRA"), (12, 13, 25, 36), (1, 4, 9, 12), (0, 7)
    ):
        resultado = calcular_contratacion(
            EntradaContratacion(
                personas=3,
                sueldo=Decimal("733.37"),
                meses=meses,
                sbu=Decimal(482),
                inicio=date(2027, inicio, 1),
                region=region,
                reclutamiento=Decimal("301.5"),
                otros_beneficios=Decimal("17.333"),
                ingreso_mensual=Decimal("1666.67"),
                meses_rampa=7,
                aporte_asumido=asumido,
                decimos_acumulados=acumulados,
                meses_previos=previos,
                reparte_utilidades=True,
            )
        )
        detalle = resultado["detalle"]
        total = resultado["costo_total"]
        pagos = sum(Decimal(m["pago"]) for m in detalle["calendario"])
        assert pagos + Decimal(detalle["queda_por_pagar"]) == total
        assert Decimal(detalle["queda_por_pagar"]) >= 0
        assert sum(Decimal(r["total"]) for r in detalle["rubros"]) == total
        assert sum(map(Decimal, detalle["total_por_anio"])) == total
        assert sum(Decimal(m["costo"]) for m in detalle["calendario"]) == total


def test_every_province_has_a_known_calendar() -> None:
    assert all(not region_decimo_cuarto(p)[1] for p in PROVINCES)
    assert region_decimo_cuarto("  MANABI ") == ("COSTA", False)
    assert region_decimo_cuarto("Cañar") == ("SIERRA", False)
    assert region_decimo_cuarto(None) == ("SIERRA", True)
