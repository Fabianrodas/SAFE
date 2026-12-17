"""Shared comparison windows: month, year to date and moving annual total."""

from calendar import monthrange
from datetime import date
from typing import Literal

Vista = Literal["MES", "YTD", "MAT"]


def sumar_meses(periodo: date, meses: int) -> date:
    """First day of the month `meses` away from the given one."""
    indice = periodo.year * 12 + periodo.month - 1 + meses
    return date(indice // 12, indice % 12 + 1, 1)


def inicio_de(vista: Vista, corte: date) -> date:
    """First month covered by the view that ends in the month of `corte`."""
    if vista == "YTD":
        return date(corte.year, 1, 1)
    return sumar_meses(corte, -11 if vista == "MAT" else 0)


def meses_de(vista: Vista, corte: date) -> list[date]:
    inicio = inicio_de(vista, corte)
    total = (corte.year - inicio.year) * 12 + corte.month - inicio.month + 1
    return [sumar_meses(inicio, i) for i in range(total)]


def un_anio_antes(dia: date) -> date:
    """Same calendar day one year earlier; February 29 becomes February 28."""
    anio = dia.year - 1
    return date(anio, dia.month, min(dia.day, monthrange(anio, dia.month)[1]))
