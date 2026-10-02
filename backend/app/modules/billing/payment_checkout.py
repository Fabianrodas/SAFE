"""Server-priced, idempotent subscription checkout and signed mock events."""

import hashlib
import json
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnauthenticatedError
from app.modules.notifications.email_delivery import EmailNotification


async def _lock_company_subscription(session: AsyncSession, user_id: UUID) -> Any:
    role = await session.scalar(
        text(
            "SELECT r.codigo FROM public.usuario u JOIN public.rol r USING(rol_id) "
            "WHERE u.usuario_id=:user AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
        ),
        {"user": user_id},
    )
    if role != "EMPRESA":
        raise ForbiddenError("COMPANY_ROLE_REQUIRED", "Los pagos requieren una cuenta Empresa.")
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"subscription:{user_id}"},
    )
    await session.execute(
        text(
            "UPDATE public.suscripcion SET estado='VENCIDA',proximo_plan_id=NULL,"
            "cambio_plan_efectivo_en=NULL WHERE usuario_id=:user AND estado IN "
            "('PRUEBA','ACTIVA','CANCELADA') AND fecha_fin<CURRENT_DATE"
        ),
        {"user": user_id},
    )
    row = (
        (
            await session.execute(
                text(
                    "SELECT suscripcion_id,estado,plan_id,proximo_plan_id,fecha_fin,"
                    "proxima_renovacion "
                    "FROM public.suscripcion WHERE usuario_id=:user "
                    "ORDER BY fecha_inicio DESC,created_at DESC LIMIT 1 FOR UPDATE"
                ),
                {"user": user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "SUBSCRIPTION_NOT_FOUND", "Esta cuenta todavía no tiene una suscripción."
        )
    return row


def _payment_view(row: Any) -> dict[str, object]:
    return {
        "id": str(row["pago_id"]),
        "estado": row["estado"],
        "monto": f"{Decimal(row['monto']):.2f}",
        "moneda": row["moneda"].strip(),
        "referencia": row["referencia_transaccion"],
        "fecha_intento": row["fecha_intento"],
        "fecha_confirmacion": row["fecha_confirmacion"],
        "plan_codigo": row["plan_codigo"],
        "plan_nombre": row["plan_nombre"],
        "proveedor": row["proveedor"],
        "factura": row.get("numero_factura"),
        "mensaje": row.get("mensaje_proveedor"),
    }


async def _load_payment(session: AsyncSession, payment_id: UUID) -> Any:
    return (
        (
            await session.execute(
                text(
                    "SELECT p.pago_id,p.suscripcion_id,p.plan_id,p.metodo_pago_id,p.monto,p.moneda,"
                    "p.proveedor,p.referencia_transaccion,p.estado,p.fecha_intento,p.fecha_confirmacion,"
                    "pl.codigo AS plan_codigo,pl.nombre AS plan_nombre,s.usuario_id,"
                    "s.estado AS suscripcion_estado FROM public.pago p "
                    "JOIN public.plan pl USING(plan_id) "
                    "JOIN public.suscripcion s USING(suscripcion_id) WHERE p.pago_id=:id "
                    "FOR UPDATE OF p,s"
                ),
                {"id": payment_id},
            )
        )
        .mappings()
        .one_or_none()
    )


async def start_checkout(
    session: AsyncSession,
    user_id: UUID,
    idempotency_key: str,
    plan_code: str,
) -> tuple[dict[str, object], bool]:
    plan_code = plan_code.strip().upper()
    subscription = await _lock_company_subscription(session, user_id)
    subscription_id = subscription["suscripcion_id"]
    request_hash = hashlib.sha256(
        json.dumps({"plan_code": plan_code}, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    existing = (
        (
            await session.execute(
                text(
                    "SELECT pago_id,solicitud_hash FROM public.pago "
                    "WHERE suscripcion_id=:subscription "
                    "AND clave_idempotencia=:key"
                ),
                {"subscription": subscription_id, "key": idempotency_key},
            )
        )
        .mappings()
        .one_or_none()
    )
    if existing is not None:
        if existing["solicitud_hash"].strip() != request_hash:
            raise ConflictError(
                "IDEMPOTENCY_KEY_REUSED", "La clave de idempotencia ya se usó con otra solicitud."
            )
        row = await _load_payment(session, existing["pago_id"])
        return _payment_view(row), False

    if subscription["estado"] != "VENCIDA" or subscription["proxima_renovacion"] is None:
        raise ConflictError(
            "CHECKOUT_NOT_DUE", "El pago solo se habilita cuando vence el periodo actual."
        )
    pending_payment = await session.scalar(
        text(
            "SELECT pago_id FROM public.pago WHERE suscripcion_id=:subscription "
            "AND tipo_pago='SUSCRIPCION' AND estado='PENDIENTE' LIMIT 1"
        ),
        {"subscription": subscription_id},
    )
    if pending_payment is not None:
        raise ConflictError(
            "CHECKOUT_ALREADY_PENDING", "Ya hay un pago pendiente para este periodo."
        )
    target_plan_id = subscription["proximo_plan_id"] or subscription["plan_id"]
    plan = (
        (
            await session.execute(
                text(
                    "SELECT plan_id,codigo,nombre,precio_mensual,moneda FROM public.plan "
                    "WHERE plan_id=:id AND activo FOR SHARE"
                ),
                {"id": target_plan_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if plan is None:
        raise ConflictError("PLAN_NOT_AVAILABLE", "El plan solicitado no está disponible.")
    if plan["codigo"] != plan_code:
        raise ConflictError(
            "CHECKOUT_PLAN_MISMATCH", "El pago debe coincidir con el plan de renovación."
        )
    payment_method = (
        await session.execute(
            text(
                "SELECT metodo_pago_id FROM public.metodo_pago WHERE usuario_id=:user "
                "AND estado='ACTIVO' AND es_predeterminado "
                "AND (anio_expiracion,mes_expiracion)>=(date_part('year',CURRENT_DATE)::int,"
                "date_part('month',CURRENT_DATE)::int)"
            ),
            {"user": user_id},
        )
    ).scalar_one_or_none()
    if payment_method is None:
        raise ConflictError(
            "PAYMENT_METHOD_REQUIRED", "Agrega un método de pago vigente y predeterminado."
        )

    payment_id = uuid4()
    reference = f"mock_{payment_id.hex}"
    await session.execute(
        text(
            "INSERT INTO public.pago (pago_id,suscripcion_id,tipo_pago,monto,moneda,proveedor,"
            "referencia_transaccion,estado,plan_id,metodo_pago_id,clave_idempotencia,"
            "solicitud_hash) "
            "VALUES (:id,:subscription,'SUSCRIPCION',:amount,:currency,'SAFE_MOCK',:reference,"
            "'PENDIENTE',:plan,:method,:key,:request_hash)"
        ),
        {
            "id": payment_id,
            "subscription": subscription_id,
            "amount": plan["precio_mensual"],
            "currency": plan["moneda"],
            "reference": reference,
            "plan": target_plan_id,
            "method": payment_method,
            "key": idempotency_key,
            "request_hash": request_hash,
        },
    )
    return _payment_view(await _load_payment(session, payment_id)), True


async def list_user_payments(session: AsyncSession, user_id: UUID) -> list[dict[str, object]]:
    role = await session.scalar(
        text(
            "SELECT r.codigo FROM public.usuario u JOIN public.rol r USING(rol_id) "
            "WHERE u.usuario_id=:user AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
        ),
        {"user": user_id},
    )
    if role != "EMPRESA":
        raise ForbiddenError("COMPANY_ROLE_REQUIRED", "Los pagos requieren una cuenta Empresa.")
    rows = (
        (
            await session.execute(
                text(
                    "SELECT p.pago_id,p.monto,p.moneda,p.referencia_transaccion,"
                    "p.proveedor,p.estado,"
                    "p.fecha_intento,p.fecha_confirmacion,p.numero_factura,p.mensaje_proveedor,"
                    "pl.codigo AS plan_codigo,pl.nombre AS plan_nombre "
                    "FROM public.pago p JOIN public.plan pl USING(plan_id) "
                    "JOIN public.suscripcion s USING(suscripcion_id) WHERE s.usuario_id=:user "
                    "AND p.proveedor='SAFE_MOCK' "
                    "ORDER BY p.fecha_intento DESC,p.pago_id DESC LIMIT 100"
                ),
                {"user": user_id},
            )
        )
        .mappings()
        .all()
    )
    return [_payment_view(row) for row in rows]


async def apply_mock_webhook(
    session: AsyncSession,
    *,
    event_id: str,
    event_type: Literal["payment.succeeded", "payment.failed"],
    payment_id: UUID,
    amount: Decimal,
    currency: str,
    raw_body: bytes,
    notification_emails: list[EmailNotification] | None = None,
) -> bool:
    payment_type = await session.scalar(
        text("SELECT tipo_pago::text FROM public.pago WHERE pago_id=:id"), {"id": payment_id}
    )
    if payment_type == "CONTACTO_PROFESIONAL":
        from app.modules.marketplace.payments import apply_marketplace_mock_webhook

        return await apply_marketplace_mock_webhook(
            session,
            event_id=event_id,
            event_type=event_type,
            payment_id=payment_id,
            amount=amount,
            currency=currency,
            raw_body=raw_body,
            notification_emails=notification_emails,
        )

    payload_hash = hashlib.sha256(raw_body).hexdigest()
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"payment-event:{event_id}"},
    )
    existing = (
        await session.execute(
            text("SELECT payload_hash FROM public.evento_pago_mock WHERE proveedor_evento_id=:id"),
            {"id": event_id},
        )
    ).scalar_one_or_none()
    if existing is not None:
        if existing.strip() != payload_hash:
            raise ConflictError(
                "WEBHOOK_EVENT_ID_REUSED", "El evento ya existe con otro contenido."
            )
        return True

    payment = await _load_payment(session, payment_id)
    if payment is None or payment["proveedor"] != "SAFE_MOCK":
        raise NotFoundError("PAYMENT_NOT_FOUND", "No encontramos el pago asociado al evento.")
    if Decimal(payment["monto"]) != amount or payment["moneda"].strip() != currency:
        raise ConflictError(
            "PAYMENT_AMOUNT_MISMATCH", "El importe del evento no coincide con el pago."
        )
    succeeded = event_type == "payment.succeeded"
    if succeeded and payment["suscripcion_estado"] != "VENCIDA":
        raise ConflictError("SUBSCRIPTION_STATE_CHANGED", "La suscripción ya no acepta este pago.")

    await session.execute(
        text(
            "INSERT INTO public.evento_pago_mock "
            "(pago_id,proveedor_evento_id,payload_hash,tipo_evento) "
            "VALUES (:payment,:event,:hash,:type)"
        ),
        {"payment": payment_id, "event": event_id, "hash": payload_hash, "type": event_type},
    )
    if payment["estado"] != "PENDIENTE":
        return True
    await session.execute(
        text(
            "UPDATE public.pago SET estado=:state,fecha_confirmacion=now(),"
            "mensaje_proveedor=:message "
            "WHERE pago_id=:id AND estado='PENDIENTE'"
        ),
        {
            "state": "APROBADO" if succeeded else "RECHAZADO",
            "message": "Confirmado por SAFE_MOCK" if succeeded else "Rechazado por SAFE_MOCK",
            "id": payment_id,
        },
    )
    if succeeded:
        activated = await session.execute(
            text(
                "UPDATE public.suscripcion SET estado='ACTIVA',plan_id=:plan,"
                "metodo_pago_id=:method,fecha_inicio=CURRENT_DATE,"
                "fecha_fin=(CURRENT_DATE + INTERVAL '1 month - 1 day')::date,"
                "proxima_renovacion=(CURRENT_DATE + INTERVAL '1 month')::date,"
                "renovacion_automatica=true,fecha_cancelacion=NULL,motivo_cancelacion=NULL,"
                "proximo_plan_id=NULL,cambio_plan_efectivo_en=NULL "
                "WHERE suscripcion_id=:subscription AND estado='VENCIDA' "
                "RETURNING suscripcion_id"
            ),
            {
                "plan": payment["plan_id"],
                "method": payment["metodo_pago_id"],
                "subscription": payment["suscripcion_id"],
            },
        )
        if activated.scalar_one_or_none() is None:
            raise ConflictError(
                "SUBSCRIPTION_STATE_CHANGED", "La suscripción ya no acepta este pago."
            )
    return False


def require_valid_mock_signature(gateway: Any, body: bytes, signature: str | None) -> None:
    if signature is None or not gateway.verify_webhook(body, signature):
        raise UnauthenticatedError(
            "PAYMENT_SIGNATURE_INVALID", "La firma del proveedor no es válida."
        )
