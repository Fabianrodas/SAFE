"""Contract of the monthly hiring detail stored with each simulation."""

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict


class _Cerrado(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RubroContratacion(_Cerrado):
    codigo: str
    nombre: str
    por_anio: list[Decimal]
    total: Decimal


class ConceptoPago(_Cerrado):
    codigo: str
    nombre: str
    valor: Decimal


class MesContratacion(_Cerrado):
    mes: int
    periodo: date
    ingreso: Decimal
    costo: Decimal
    pago: Decimal
    conceptos: list[ConceptoPago]


class ColaboradorContratacion(_Cerrado):
    sueldo: Decimal
    descuento_iess: Decimal
    decimos_mensuales: Decimal
    fondos_reserva: Decimal
    recibe_al_inicio: Decimal
    recibe_con_fondos: Decimal


class DetalleContratacion(_Cerrado):
    version: Literal[1]
    inicio: date
    region: Literal["COSTA", "SIERRA"]
    region_estimada: bool
    aporte_asumido: bool
    decimos_acumulados: bool
    mes_inicio_fondos: int
    mes_recuperacion: int | None
    total: Decimal
    total_por_anio: list[Decimal]
    queda_por_pagar: Decimal
    rubros: list[RubroContratacion]
    calendario: list[MesContratacion]
    colaborador: ColaboradorContratacion
