"""Background and request-triggered cleanup for Marketplace reservations."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.modules.marketplace.refunds import refund_safe_mock_marketplace_payment
from app.modules.marketplace.reminders import send_due_appointment_reminders

logger = logging.getLogger("app.marketplace.lifecycle")
EXPIRATION_INTERVAL_SECONDS = 60
EXPIRATION_BATCH_SIZE = 100


async def expire_overdue_marketplace_requests(
    session: AsyncSession,
    *,
    environment: str,
    now: datetime | None = None,
    batch_size: int = EXPIRATION_BATCH_SIZE,
) -> int:
    """Expire unpaid holds and unanswered requests, refunding eligible mock payments.

    Lock order is payment then request, matching the mock payment callback and the
    collaborator rejection path. Expiration has no dependency on email delivery.
    """
    now = now or datetime.now(UTC)
    candidates = (
        (
            await session.execute(
                text(
                    "SELECT solicitud_contacto_id FROM public.solicitud_contacto "
                    "WHERE (estado='PENDIENTE_PAGO' AND hold_expira_at<=:now) "
                    "OR (estado='ENVIADA' AND COALESCE(respuesta_expira_at,"
                    "created_at+interval '48 hours')<=:now) "
                    "ORDER BY COALESCE(hold_expira_at,respuesta_expira_at,created_at) "
                    "LIMIT :batch_size"
                ),
                {"now": now, "batch_size": batch_size},
            )
        )
        .scalars()
        .all()
    )

    expired = 0
    for request_id in candidates:
        request_id = UUID(str(request_id))
        payments = (
            (
                await session.execute(
                    text(
                        "SELECT pago_id,estado,proveedor FROM public.pago "
                        "WHERE solicitud_contacto_id=:request_id "
                        "AND tipo_pago='CONTACTO_PROFESIONAL' "
                        "ORDER BY pago_id FOR UPDATE"
                    ),
                    {"request_id": request_id},
                )
            )
            .mappings()
            .all()
        )
        request = (
            (
                await session.execute(
                    text(
                        "SELECT estado,monto_cotizado,hold_expira_at,respuesta_expira_at,"
                        "created_at "
                        "FROM public.solicitud_contacto WHERE solicitud_contacto_id=:request_id "
                        "FOR UPDATE"
                    ),
                    {"request_id": request_id},
                )
            )
            .mappings()
            .one_or_none()
        )
        if request is None:
            continue
        response_deadline = request["respuesta_expira_at"] or (
            request["created_at"] + timedelta(hours=48)
        )
        due = (
            request["estado"] == "PENDIENTE_PAGO"
            and request["hold_expira_at"] is not None
            and request["hold_expira_at"] <= now
        ) or (request["estado"] == "ENVIADA" and response_deadline <= now)
        if not due:
            continue

        approved = [payment for payment in payments if payment["estado"] == "APROBADO"]
        pending = [payment for payment in payments if payment["estado"] == "PENDIENTE"]
        if len(approved) > 1 or (request["estado"] == "ENVIADA" and pending):
            continue
        if approved:
            payment = approved[0]
            if payment["proveedor"] != "SAFE_MOCK" or environment not in ("local", "test"):
                continue
            await refund_safe_mock_marketplace_payment(
                session,
                payment_id=payment["pago_id"],
                request_id=request_id,
                environment=environment,
                reason="Reembolso simulado SAFE_MOCK por vencimiento de respuesta",
            )

        changed = await session.scalar(
            text(
                "UPDATE public.solicitud_contacto SET estado='CADUCADA',"
                "fecha_respuesta=:now,caducada_en=:now,updated_at=:now "
                "WHERE solicitud_contacto_id=:request_id "
                "AND ((estado='PENDIENTE_PAGO' AND hold_expira_at<=:now) "
                "OR (estado='ENVIADA' AND COALESCE(respuesta_expira_at,"
                "created_at+interval '48 hours')<=:now)) "
                "RETURNING solicitud_contacto_id"
            ),
            {"request_id": request_id, "now": now},
        )
        if changed is not None:
            expired += 1
    return expired


async def marketplace_expiration_worker(
    session_factory: async_sessionmaker[AsyncSession], environment: str
) -> None:
    """Run a small idempotent expiration pass without relying on external email."""
    while True:
        try:
            async with session_factory() as session:
                changed = await expire_overdue_marketplace_requests(
                    session, environment=environment
                )
                changed += await send_due_appointment_reminders(session, datetime.now(UTC))
                if changed:
                    await session.commit()
                else:
                    await session.rollback()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("No se pudieron vencer las solicitudes pendientes de Marketplace")
        await asyncio.sleep(EXPIRATION_INTERVAL_SECONDS)
