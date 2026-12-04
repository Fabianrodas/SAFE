"""One-time refunds for SAFE_MOCK Marketplace payments."""

import hashlib
import json
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError


async def refund_safe_mock_marketplace_payment(
    session: AsyncSession,
    *,
    payment_id: UUID,
    request_id: UUID,
    environment: str,
    reason: str,
) -> bool:
    """Refund one approved test payment while preserving its idempotent audit event.

    Callers may lock the payment before this helper; the repeated row lock is safe and
    ensures standalone callers follow the same payment-before-request ordering.
    """
    payment = (
        (
            await session.execute(
                text(
                    "SELECT estado,proveedor FROM public.pago "
                    "WHERE pago_id=:payment_id AND solicitud_contacto_id=:request_id "
                    "AND tipo_pago='CONTACTO_PROFESIONAL' FOR UPDATE"
                ),
                {"payment_id": payment_id, "request_id": request_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if payment is None or payment["estado"] != "APROBADO":
        return False
    if payment["proveedor"] != "SAFE_MOCK" or environment not in ("local", "test"):
        raise ConflictError(
            "MARKETPLACE_REFUND_REQUIRES_MANUAL_REVIEW",
            "No podemos confirmar este reembolso automáticamente. Contacta al equipo SAFE.",
        )

    event_id = f"safe-mock-refund-{payment_id}"
    payload_hash = hashlib.sha256(
        json.dumps(
            {
                "payment_id": str(payment_id),
                "request_id": str(request_id),
                "type": "payment.refunded",
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    ).hexdigest()
    await session.execute(
        text(
            "INSERT INTO public.evento_pago_mock "
            "(pago_id,proveedor_evento_id,payload_hash,tipo_evento) "
            "VALUES (:payment_id,:event_id,:payload_hash,'payment.refunded') "
            "ON CONFLICT (proveedor_evento_id) DO NOTHING"
        ),
        {
            "payment_id": payment_id,
            "event_id": event_id,
            "payload_hash": payload_hash,
        },
    )
    refunded = await session.scalar(
        text(
            "UPDATE public.pago SET estado='REEMBOLSADO',"
            "fecha_confirmacion=clock_timestamp(),mensaje_proveedor=:message "
            "WHERE pago_id=:payment_id AND estado='APROBADO' AND proveedor='SAFE_MOCK' "
            "RETURNING pago_id"
        ),
        {"payment_id": payment_id, "message": reason[:250]},
    )
    return refunded is not None
