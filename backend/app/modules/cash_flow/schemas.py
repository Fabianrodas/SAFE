"""Strict API contracts for the company cash ledger."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

CashDirection = Literal["COBRO", "PAGO"]
CashMovementState = Literal["PROGRAMADO", "PARCIAL", "EJECUTADO", "VENCIDO", "CANCELADO"]
CashOrigin = Literal["MANUAL", "OBLIGACION"]


class CashOpeningBalanceWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    monto: Decimal = Field(ge=0, max_digits=18, decimal_places=2)
    fecha_corte: date
    revision: int | None = Field(default=None, ge=1)


class CashMovementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tipo: CashDirection
    concepto: str = Field(min_length=1, max_length=180)
    monto: Decimal = Field(gt=0, max_digits=18, decimal_places=2)
    moneda: Literal["USD"] = "USD"
    fecha_prevista: date
    obligacion_empresa_id: UUID | None = None


class CashMovementUpdate(CashMovementCreate):
    revision: int = Field(ge=1)


class CashSettlementWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    monto: Decimal = Field(gt=0, max_digits=18, decimal_places=2)
    fecha_efectiva: date


class CashSettlementReversal(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fecha_efectiva: date


class CashOpeningBalance(BaseModel):
    monto: Decimal
    moneda: Literal["USD"]
    fecha_corte: date
    revision: int
    historial: list[dict[str, object]] = Field(default_factory=list)


class CashObligationSource(BaseModel):
    obligacion_empresa_id: UUID
    codigo: str
    nombre: str
    estado_monto: Literal[
        "NO_APLICA",
        "SIN_DATOS_PARA_ESTIMAR",
        "PENDIENTE_REVISION",
        "CERO_COMPROBADO",
        "ESTIMADO",
    ]
    traza_monto: dict[str, object] | None


class CashSettlementEvent(BaseModel):
    ejecucion_id: UUID
    tipo_evento: Literal["EJECUCION", "REVERSO"]
    monto: Decimal
    fecha_efectiva: date
    revierte_ejecucion_id: UUID | None


class CashMovementItem(BaseModel):
    movimiento_id: UUID
    tipo: CashDirection
    concepto: str
    monto: Decimal
    moneda: Literal["USD"]
    fecha_prevista: date
    fecha_efectiva: date | None
    monto_ejecutado: Decimal
    monto_pendiente: Decimal
    estado: CashMovementState
    origen: CashOrigin
    revision: int | None
    obligacion: CashObligationSource | None
    historial: list[dict[str, object]] = Field(default_factory=list)
    ejecuciones: list[CashSettlementEvent] = Field(default_factory=list)


class CashUnquantifiedObligation(BaseModel):
    obligacion_empresa_id: UUID
    codigo: str
    nombre: str
    fecha_limite: date
    estado_monto: Literal["SIN_DATOS_PARA_ESTIMAR", "PENDIENTE_REVISION"]
    traza_monto: dict[str, object] | None


class CashDailyProjection(BaseModel):
    fecha: date
    saldo_cierre: Decimal


class CashFlowResponse(BaseModel):
    empresa_id: UUID
    fecha_corte: date
    fecha_fin_proyeccion: date
    moneda: Literal["USD"] = "USD"
    saldo_inicial: CashOpeningBalance | None
    saldo_real: Decimal
    saldo_proyectado_30_dias: Decimal
    proyeccion: list[CashDailyProjection]
    movimientos: list[CashMovementItem]
    obligaciones_sin_monto: list[CashUnquantifiedObligation]


class CashFlowExportFilters(BaseModel):
    fecha_corte: date
    desde: date | None
    hasta: date | None
    tipo: CashDirection | None
    estado: CashMovementState | None
    filas: int


class CashMovementCancel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision: int = Field(ge=1)


class CashOpeningBalanceResponse(BaseModel):
    empresa_id: UUID
    monto: float
    moneda: Literal["USD"]
    fecha_corte: date
    revision: int
    updated_at: datetime


class CashMovementRecordResponse(BaseModel):
    movimiento_id: UUID
    empresa_id: UUID
    tipo: CashDirection
    concepto: str
    monto: float
    moneda: Literal["USD"]
    fecha_prevista: date
    obligacion_empresa_id: UUID | None
    estado: Literal["PROGRAMADO", "CANCELADO"]
    revision: int
    created_by: UUID | None
    updated_by: UUID | None
    created_at: datetime
    updated_at: datetime


class CashExecutionRecordResponse(BaseModel):
    ejecucion_id: UUID
    movimiento_id: UUID
    tipo_evento: Literal["EJECUCION", "REVERSO"]
    monto: float
    fecha_efectiva: date
    revierte_ejecucion_id: UUID | None
    created_by: UUID | None
    created_at: datetime
