"""Response contracts for subscription billing endpoints."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class PlanSummaryResponse(BaseModel):
    codigo: str
    nombre: str
    precio_mensual: str
    moneda: str
    dias_prueba: int


class UpcomingPlanResponse(BaseModel):
    codigo: str
    nombre: str
    precio_mensual: str
    moneda: str


class PublicPlanResponse(PlanSummaryResponse):
    descripcion: str | None
    nivel_soporte: str | None
    destacado: bool
    limits: dict[str, int]
    modules: list[str]


class EntitlementsResponse(BaseModel):
    has_entitlements: bool
    subscription_state: str | None
    plan: PlanSummaryResponse | None
    modules: list[str]
    limits: dict[str, int]


class SubscriptionResponse(BaseModel):
    estado: str
    fecha_inicio: date
    fecha_fin: date | None
    proxima_renovacion: date | None
    renovacion_automatica: bool
    fecha_cancelacion: datetime | None
    plan: PlanSummaryResponse
    proximo_plan: UpcomingPlanResponse | None
    cambio_plan_efectivo_en: date | None
    has_entitlements: bool


class PaymentHistoryResponse(BaseModel):
    id: str
    estado: Literal["PENDIENTE", "APROBADO", "RECHAZADO", "REEMBOLSADO"]
    monto: str
    moneda: str
    referencia: str
    fecha_intento: datetime
    fecha_confirmacion: datetime | None
    plan_codigo: str
    plan_nombre: str
    proveedor: str
    factura: str | None
    mensaje: str | None


class PaymentMethodResponse(BaseModel):
    id: str
    tipo: Literal["Tarjeta de crédito", "Tarjeta de débito"]
    marca: Literal["Visa", "Mastercard", "Tarjeta"]
    ultimos_cuatro: str | None
    mes_expiracion: int
    anio_expiracion: int
    predeterminado: bool
    estado: Literal["ACTIVO"]


class PaymentWebhookResponse(BaseModel):
    accepted: bool
    duplicate: bool
