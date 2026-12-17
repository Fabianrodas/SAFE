"""Response contracts for financial draft and indicator endpoints."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel


class FinancialDraftResponse(BaseModel):
    id: str
    empresa_id: str
    periodo: date
    periodo_cerrado: bool
    sin_actividad: bool
    cierre_completo: bool
    calidad_datos: Literal[
        "BORRADOR",
        "PERIODO_ABIERTO",
        "CIERRE_INCOMPLETO",
        "SIN_ACTIVIDAD_CONFIRMADA",
        "CIERRE_CONFIRMADO",
    ]
    version: int
    revision_borrador: int | None
    estado: Literal["BORRADOR", "VIGENTE", "REEMPLAZADO"]
    cluster: str
    utilidad_neta: str
    descuadre_balance: str
    balance_cuadrado: bool
    observaciones: str | None
    valores: dict[str, str]


class FinancialMagnitudeResponse(BaseModel):
    codigo: str
    version: str
    expresion: str


class FinancialIndicatorResponse(BaseModel):
    id: str
    registro_financiero_id: str
    codigo: str
    factor: Literal["LIQUIDEZ", "SOLVENCIA", "GESTION", "RENTABILIDAD"]
    nombre: str
    unidad: Literal["RATIO", "PORCENTAJE", "VECES", "DIAS"] | None
    descripcion: str | None
    valor: Decimal | None
    semaforo: Literal["VERDE", "AMARILLO", "ROJO", "NO_DISPONIBLE"] | None
    estado_calculo: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    version_formula: str
    formula: str
    magnitudes: list[FinancialMagnitudeResponse]
    metadata_snapshot_completa: bool
    fecha_corte: date
    umbral_bueno: Decimal | None
    umbral_regular: Decimal | None
    mejor_si_mayor: bool | None


class ConfirmedFinancialRecordResponse(FinancialDraftResponse):
    indicadores: list[FinancialIndicatorResponse]


class FinancialRecordVersionResponse(BaseModel):
    id: str
    version: int
    estado: Literal["VIGENTE", "REEMPLAZADO"]
    creado_en: datetime
    reemplazado_en: datetime | None
    sustituido_por_version: int | None


class FinancialIndicatorHistoryItemResponse(BaseModel):
    codigo: str
    valor: Decimal | None
    semaforo: Literal["VERDE", "AMARILLO", "ROJO", "NO_DISPONIBLE"] | None
    estado_calculo: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    factor: Literal["LIQUIDEZ", "SOLVENCIA", "GESTION", "RENTABILIDAD"]
    nombre: str
    descripcion: str | None
    unidad: Literal["RATIO", "PORCENTAJE", "VECES", "DIAS"] | None
    version_formula: str
    formula: str
    magnitudes: list[FinancialMagnitudeResponse]
    metadata_snapshot_completa: bool
    fecha_corte: date
    umbral_bueno: Decimal | None
    umbral_regular: Decimal | None
    mejor_si_mayor: bool | None


class FinancialIndicatorHistoryResponse(BaseModel):
    id: str
    periodo: date
    version: int
    estado: Literal["VIGENTE", "REEMPLAZADO"]
    indicadores: list[FinancialIndicatorHistoryItemResponse]


class ComparedFinancialPeriodResponse(BaseModel):
    id: str
    periodo: date
    version: int


class ComparedIndicatorValueResponse(BaseModel):
    valor: Decimal | None
    semaforo: Literal["VERDE", "AMARILLO", "ROJO", "NO_DISPONIBLE"] | None
    estado_calculo: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    unidad: Literal["RATIO", "PORCENTAJE", "VECES", "DIAS"] | None
    version_formula: str
    formula: str
    umbral_bueno: Decimal | None
    umbral_regular: Decimal | None
    mejor_si_mayor: bool | None
    fecha_corte: date | None


class FinancialBenchmarkResponse(BaseModel):
    id: str
    periodo_referencia: date
    fuente: str
    cantidad_muestra: int
    percentiles: list[str]
    percentil_estimado: str | None
    posicion: Literal["POR_DEBAJO_P10", "DENTRO_P10_P90", "POR_ENCIMA_P90"]


class FinancialIndicatorComparisonItemResponse(BaseModel):
    codigo: str
    factor: Literal["LIQUIDEZ", "SOLVENCIA", "GESTION", "RENTABILIDAD"]
    nombre: str
    unidad: Literal["RATIO", "PORCENTAJE", "VECES", "DIAS"] | None
    mejor_si_mayor: bool | None
    a: ComparedIndicatorValueResponse
    b: ComparedIndicatorValueResponse
    comparable: bool
    motivo_no_comparable: str | None
    variacion: str | None
    variacion_porcentual: str | None
    benchmark: FinancialBenchmarkResponse | None


class FinancialIndicatorComparisonResponse(BaseModel):
    periodo_a: ComparedFinancialPeriodResponse
    periodo_b: ComparedFinancialPeriodResponse
    indicadores: list[FinancialIndicatorComparisonItemResponse]


class FinancialPeriodWindowResponse(BaseModel):
    desde: date
    hasta: date
    disponible: bool
    meses_faltantes: list[date]
    valores: dict[str, str]


class FinancialPeriodAmountResponse(BaseModel):
    codigo: Literal["INGRESOS", "GASTOS", "UTILIDAD_NETA", "CAPITAL_TRABAJO", "ACTIVO_TOTAL"]
    mejor_si_mayor: bool
    actual: str | None
    anterior: str | None
    variacion: str | None
    variacion_porcentual: str | None


class FinancialPeriodIndicatorResponse(BaseModel):
    codigo: str
    factor: Literal["LIQUIDEZ", "SOLVENCIA", "GESTION", "RENTABILIDAD"]
    nombre: str
    unidad: Literal["RATIO", "PORCENTAJE", "VECES", "DIAS"] | None
    mejor_si_mayor: bool | None
    formula: str
    version_formula: str
    actual: Decimal | None
    estado_actual: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    anterior: Decimal | None
    estado_anterior: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    comparable: bool
    motivo_no_comparable: str | None
    variacion: str | None
    variacion_porcentual: str | None


class FinancialPeriodViewResponse(BaseModel):
    vista: Literal["MES", "YTD", "MAT"]
    actual: FinancialPeriodWindowResponse
    referencia: FinancialPeriodWindowResponse
    montos: list[FinancialPeriodAmountResponse]
    indicadores: list[FinancialPeriodIndicatorResponse]
