"""Server-priced Marketplace payment intents and mock settlement."""

import hashlib
import json
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.billing.payment_gateway import MockPaymentGateway, mock_payments_enabled
from app.modules.marketplace.availability import lock_marketplace_date
from app.modules.marketplace.schemas import (
    MarketplacePaymentStatusResponse,
    MarketplacePaymentSummary,
)
from app.modules.marketplace.search import _require_marketplace_access
from app.modules.notifications.collaborator import create_collaborator_notification
from app.modules.notifications.collaborator_schemas import CollaboratorNotificationCategory

MARKETPLACE_COMMISSION_RATE = Decimal("10.00")
_USD_CENT = Decimal("0.01")


def marketplace_mock_checkout_enabled(environment: str, provider: str = "SAFE_MOCK") -> bool:
    """The mock payment path is never a settlement option outside local/test."""
    return mock_payments_enabled(environment, provider)


def split_marketplace_amount(gross: Decimal, rate: Decimal) -> tuple[Decimal, Decimal]:
    """Return the commission and professional net using exact USD cent rounding."""
    if not isinstance(gross, Decimal) or not isinstance(rate, Decimal):
        raise ValueError("Marketplace amounts and rates must be Decimal values.")
    if not gross.is_finite() or not rate.is_finite():
        raise ValueError("Marketplace amounts and rates must be finite.")
    gross_exponent = gross.as_tuple().exponent
    rate_exponent = rate.as_tuple().exponent
    if not isinstance(gross_exponent, int) or not isinstance(rate_exponent, int):
        raise ValueError("Marketplace amounts and rates must be finite.")
    if gross < 0 or gross_exponent < -2:
        raise ValueError("Marketplace gross must be nonnegative USD cents.")
    if rate < 0 or rate > Decimal("100") or rate_exponent < -2:
        raise ValueError("Marketplace commission rate must be between 0 and 100 percent.")
    commission = (gross * rate / Decimal("100")).quantize(_USD_CENT, rounding=ROUND_HALF_UP)
    if commission > gross:
        raise ValueError("Marketplace commission cannot exceed the gross amount.")
    return commission, (gross - commission).quantize(_USD_CENT, rounding=ROUND_HALF_UP)


async def _owned_reservation(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    request_id: UUID,
    lock: bool = False,
) -> RowMapping:
    query = (
        "SELECT reservation.solicitud_contacto_id,reservation.empresa_id,"
        "reservation.colaborador_id,reservation.servicio_id,reservation.estado,"
        "reservation.monto_cotizado,reservation.hold_expira_at,"
        "reservation.contacto_liberado_at "
        "FROM public.solicitud_contacto reservation "
        "JOIN public.empresa company ON company.empresa_id=reservation.empresa_id "
        "AND company.usuario_id=:user_id AND company.estado='ACTIVA' "
        "JOIN public.sesion_usuario active ON active.sesion_id=:session_id "
        "AND active.usuario_id=:user_id AND company.empresa_id=:active_company_id "
        "AND active.revocada=false AND active.fecha_cierre IS NULL "
        "AND active.fecha_expiracion>clock_timestamp() "
        "WHERE reservation.solicitud_contacto_id=:request_id"
    )
    if lock:
        query += " FOR UPDATE OF reservation"
    row = (
        (
            await session.execute(
                text(query),
                {
                    "user_id": user_id,
                    "session_id": session_id,
                    "request_id": request_id,
                    "active_company_id": active_company_id,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    return row


async def _load_marketplace_payment(session: AsyncSession, payment_id: UUID) -> RowMapping | None:
    row = (
        (
            await session.execute(
                text(
                    "SELECT payment.pago_id,payment.solicitud_contacto_id,payment.monto,"
                    "payment.moneda,payment.proveedor,payment.estado,payment.fecha_intento,"
                    "payment.fecha_confirmacion,payment.comision_porcentaje,payment.comision,"
                    "payment.neto_profesional,reservation.estado AS solicitud_estado,"
                    "reservation.hold_expira_at,reservation.contacto_liberado_at "
                    "FROM public.pago payment JOIN public.solicitud_contacto reservation "
                    "ON reservation.solicitud_contacto_id=payment.solicitud_contacto_id "
                    "WHERE payment.pago_id=:payment_id "
                    "AND payment.tipo_pago='CONTACTO_PROFESIONAL'"
                ),
                {"payment_id": payment_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    return row


def _payment_summary(row: RowMapping) -> MarketplacePaymentSummary:
    return MarketplacePaymentSummary(
        id=row["pago_id"],
        estado=row["estado"],
        monto=Decimal(row["monto"]),
        moneda=row["moneda"].strip(),
        comision_porcentaje=Decimal(row["comision_porcentaje"]),
        comision=Decimal(row["comision"]),
        neto_profesional=Decimal(row["neto_profesional"]),
        proveedor=row["proveedor"],
        fecha_intento=row["fecha_intento"],
        fecha_confirmacion=row["fecha_confirmacion"],
        contacto_liberado_at=row["contacto_liberado_at"],
    )


async def _status_response(
    session: AsyncSession,
    *,
    reservation: RowMapping,
    simulacion_permitida: bool,
    payment_id: UUID | None = None,
) -> MarketplacePaymentStatusResponse:
    hold_vigente = bool(
        await session.scalar(
            text(
                "SELECT hold_expira_at>clock_timestamp() FROM public.solicitud_contacto "
                "WHERE solicitud_contacto_id=:request_id"
            ),
            {"request_id": reservation["solicitud_contacto_id"]},
        )
    )
    payment_filter = "AND payment.pago_id=:payment_id " if payment_id is not None else ""
    payment_row = (
        (
            await session.execute(
                text(
                    "SELECT payment.pago_id,payment.solicitud_contacto_id,payment.monto,"
                    "payment.moneda,payment.proveedor,payment.estado,payment.fecha_intento,"
                    "payment.fecha_confirmacion,payment.comision_porcentaje,payment.comision,"
                    "payment.neto_profesional,reservation.estado AS solicitud_estado,"
                    "reservation.hold_expira_at,reservation.contacto_liberado_at "
                    "FROM public.pago payment JOIN public.solicitud_contacto reservation "
                    "ON reservation.solicitud_contacto_id=payment.solicitud_contacto_id "
                    "WHERE payment.solicitud_contacto_id=:request_id "
                    + payment_filter
                    + "AND payment.tipo_pago='CONTACTO_PROFESIONAL' "
                    + "ORDER BY payment.fecha_intento DESC,payment.pago_id DESC LIMIT 1"
                ),
                {
                    "request_id": reservation["solicitud_contacto_id"],
                    **({"payment_id": payment_id} if payment_id is not None else {}),
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    return MarketplacePaymentStatusResponse(
        solicitud_id=reservation["solicitud_contacto_id"],
        solicitud_estado=reservation["estado"],
        hold_expira_at=reservation["hold_expira_at"],
        hold_vigente=hold_vigente,
        pago=_payment_summary(payment_row) if payment_row is not None else None,
        simulacion_permitida=simulacion_permitida,
    )


async def create_marketplace_checkout(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    request_id: UUID,
    idempotency_key: str,
    simulacion_permitida: bool,
) -> tuple[MarketplacePaymentStatusResponse, bool]:
    await _require_marketplace_access(session, user_id)
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"marketplace-payment:{request_id}"},
    )
    reservation = await _owned_reservation(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        request_id=request_id,
        lock=True,
    )
    request_hash = hashlib.sha256(f"marketplace-checkout:{request_id}".encode()).hexdigest()
    existing = (
        (
            await session.execute(
                text(
                    "SELECT pago_id,solicitud_hash FROM public.pago "
                    "WHERE solicitud_contacto_id=:request_id AND clave_idempotencia=:key"
                ),
                {"request_id": request_id, "key": idempotency_key},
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
        return await _status_response(
            session,
            reservation=reservation,
            simulacion_permitida=simulacion_permitida,
            payment_id=existing["pago_id"],
        ), False

    if reservation["estado"] != "PENDIENTE_PAGO":
        raise ConflictError(
            "MARKETPLACE_REQUEST_ALREADY_SENT", "Esta solicitud ya no acepta otro pago."
        )
    hold_is_valid = await session.scalar(
        text(
            "SELECT hold_expira_at>clock_timestamp() FROM public.solicitud_contacto "
            "WHERE solicitud_contacto_id=:id"
        ),
        {"id": request_id},
    )
    if not hold_is_valid:
        raise ConflictError("MARKETPLACE_HOLD_EXPIRED", "La retención del horario venció.")

    pending_id = await session.scalar(
        text(
            "SELECT pago_id FROM public.pago WHERE solicitud_contacto_id=:request_id "
            "AND tipo_pago='CONTACTO_PROFESIONAL' AND estado='PENDIENTE' LIMIT 1"
        ),
        {"request_id": request_id},
    )
    if pending_id is not None:
        raise ConflictError(
            "MARKETPLACE_PAYMENT_ALREADY_PENDING", "Ya hay un pago pendiente para esta solicitud."
        )

    payment_method_id = await session.scalar(
        text(
            "SELECT metodo_pago_id FROM public.metodo_pago WHERE usuario_id=:user_id "
            "AND estado='ACTIVO' AND es_predeterminado AND proveedor='SAFE_MOCK' "
            "AND (anio_expiracion,mes_expiracion)>=(date_part('year',CURRENT_DATE)::int,"
            "date_part('month',CURRENT_DATE)::int) FOR SHARE"
        ),
        {"user_id": user_id},
    )
    if payment_method_id is None:
        raise ConflictError(
            "PAYMENT_METHOD_REQUIRED", "Agrega un método de pago vigente y predeterminado."
        )

    gross = Decimal(reservation["monto_cotizado"])
    if gross <= 0:
        raise UnprocessableError(
            "MARKETPLACE_QUOTE_INVALID", "El precio del servicio no permite crear un pago."
        )
    commission, professional_net = split_marketplace_amount(gross, MARKETPLACE_COMMISSION_RATE)
    payment_id = uuid4()
    reference = f"mock_{payment_id.hex}"
    await session.execute(
        text(
            "INSERT INTO public.pago (pago_id,solicitud_contacto_id,tipo_pago,monto,moneda,"
            "proveedor,referencia_transaccion,estado,metodo_pago_id,clave_idempotencia,"
            "solicitud_hash,comision_porcentaje,comision,neto_profesional) "
            "VALUES (:id,:request_id,'CONTACTO_PROFESIONAL',:gross,'USD','SAFE_MOCK',"
            ":reference,'PENDIENTE',:method,:key,:request_hash,:rate,:commission,:net)"
        ),
        {
            "id": payment_id,
            "request_id": request_id,
            "gross": gross,
            "reference": reference,
            "method": payment_method_id,
            "key": idempotency_key,
            "request_hash": request_hash,
            "rate": MARKETPLACE_COMMISSION_RATE,
            "commission": commission,
            "net": professional_net,
        },
    )
    await session.execute(
        text(
            "UPDATE public.solicitud_contacto SET metodo_pago_id=:method "
            "WHERE solicitud_contacto_id=:request_id"
        ),
        {"method": payment_method_id, "request_id": request_id},
    )
    reservation = await _owned_reservation(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        request_id=request_id,
    )
    return await _status_response(
        session,
        reservation=reservation,
        simulacion_permitida=simulacion_permitida,
        payment_id=payment_id,
    ), True


async def get_marketplace_payment_status(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    request_id: UUID,
    simulacion_permitida: bool,
) -> MarketplacePaymentStatusResponse:
    await _require_marketplace_access(session, user_id)
    reservation = await _owned_reservation(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        request_id=request_id,
    )
    return await _status_response(
        session, reservation=reservation, simulacion_permitida=simulacion_permitida
    )


async def apply_marketplace_mock_webhook(
    session: AsyncSession,
    *,
    event_id: str,
    event_type: Literal["payment.succeeded", "payment.failed"],
    payment_id: UUID,
    amount: Decimal,
    currency: str,
    raw_body: bytes,
) -> bool:
    payload_hash = hashlib.sha256(raw_body).hexdigest()
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"payment-event:{event_id}"},
    )
    existing = await session.scalar(
        text("SELECT payload_hash FROM public.evento_pago_mock WHERE proveedor_evento_id=:id"),
        {"id": event_id},
    )
    if existing is not None:
        if existing.strip() != payload_hash:
            raise ConflictError(
                "WEBHOOK_EVENT_ID_REUSED", "El evento ya existe con otro contenido."
            )
        return True

    payment_snapshot = (
        (
            await session.execute(
                text(
                    "SELECT payment.pago_id,payment.solicitud_contacto_id,payment.monto,"
                    "payment.moneda,payment.proveedor,payment.estado,"
                    "reservation.colaborador_id,reservation.fecha_preferida "
                    "FROM public.pago payment JOIN public.solicitud_contacto reservation "
                    "ON reservation.solicitud_contacto_id=payment.solicitud_contacto_id "
                    "WHERE payment.pago_id=:id "
                    "AND payment.tipo_pago='CONTACTO_PROFESIONAL'"
                ),
                {"id": payment_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if payment_snapshot is None or payment_snapshot["proveedor"] != "SAFE_MOCK":
        raise NotFoundError("PAYMENT_NOT_FOUND", "No encontramos el pago asociado al evento.")
    if (
        Decimal(payment_snapshot["monto"]) != amount
        or payment_snapshot["moneda"].strip() != currency
    ):
        raise ConflictError(
            "PAYMENT_AMOUNT_MISMATCH", "El importe del evento no coincide con el pago."
        )
    if payment_snapshot["fecha_preferida"] is not None:
        await lock_marketplace_date(
            session,
            collaborator_id=payment_snapshot["colaborador_id"],
            booking_date=payment_snapshot["fecha_preferida"],
        )
    payment = (
        (
            await session.execute(
                text(
                    "SELECT pago_id,solicitud_contacto_id,monto,moneda,proveedor,estado "
                    "FROM public.pago WHERE pago_id=:id "
                    "AND tipo_pago='CONTACTO_PROFESIONAL' FOR UPDATE"
                ),
                {"id": payment_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if payment is None or payment["proveedor"] != "SAFE_MOCK":
        raise NotFoundError("PAYMENT_NOT_FOUND", "No encontramos el pago asociado al evento.")
    reservation = (
        (
            await session.execute(
                text(
                    "SELECT estado,hold_expira_at,colaborador_id,motivo_cancelacion "
                    "FROM public.solicitud_contacto "
                    "WHERE solicitud_contacto_id=:id FOR UPDATE"
                ),
                {"id": payment["solicitud_contacto_id"]},
            )
        )
        .mappings()
        .one_or_none()
    )
    if reservation is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    await session.execute(
        text(
            "INSERT INTO public.evento_pago_mock "
            "(pago_id,proveedor_evento_id,payload_hash,tipo_evento) "
            "VALUES (:payment,:event,:hash,:type)"
        ),
        {"payment": payment_id, "event": event_id, "hash": payload_hash, "type": event_type},
    )
    if payment["estado"] != "PENDIENTE":
        return False

    if event_type == "payment.failed":
        await session.execute(
            text(
                "UPDATE public.pago SET estado='RECHAZADO',fecha_confirmacion=clock_timestamp(),"
                "mensaje_proveedor='Rechazado por SAFE_MOCK' "
                "WHERE pago_id=:id AND estado='PENDIENTE'"
            ),
            {"id": payment_id},
        )
        return False

    request_sent = False
    if reservation["estado"] == "PENDIENTE_PAGO":
        request_sent = bool(
            await session.scalar(
                text(
                    "UPDATE public.solicitud_contacto SET estado='ENVIADA',"
                    "respuesta_expira_at=clock_timestamp()+interval '48 hours' "
                    "WHERE solicitud_contacto_id=:id AND estado='PENDIENTE_PAGO' "
                    "AND hold_expira_at>clock_timestamp() "
                    "RETURNING solicitud_contacto_id"
                ),
                {"id": payment["solicitud_contacto_id"]},
            )
        )
    if not request_sent:
        was_cancelled = reservation["estado"] == "CANCELADA"
        refund_reason = "request_cancelled_before_payment" if was_cancelled else "request_closed"
        refund_message = (
            "Pago tardío devuelto porque la empresa canceló la solicitud"
            if was_cancelled
            else "Pago tardío devuelto porque la solicitud ya no estaba vigente"
        )
        refund_event_id = f"safe-mock-late-refund-{payment_id.hex}"
        refund_payload = json.dumps(
            {
                "payment_id": str(payment_id),
                "request_id": str(payment["solicitud_contacto_id"]),
                "type": "payment.refunded",
                "reason": refund_reason,
                "cancellation_reason": reservation["motivo_cancelacion"],
            },
            sort_keys=True,
            separators=(",", ":"),
        )
        await session.execute(
            text(
                "INSERT INTO public.evento_pago_mock "
                "(pago_id,proveedor_evento_id,payload_hash,tipo_evento) "
                "VALUES (:payment,:event,:hash,'payment.refunded')"
            ),
            {
                "payment": payment_id,
                "event": refund_event_id,
                "hash": hashlib.sha256(refund_payload.encode("utf-8")).hexdigest(),
            },
        )
        await session.execute(
            text(
                "UPDATE public.pago SET estado='REEMBOLSADO',"
                "fecha_confirmacion=clock_timestamp(),"
                "mensaje_proveedor=:message "
                "WHERE pago_id=:id AND estado='PENDIENTE'"
            ),
            {"id": payment_id, "message": refund_message},
        )
        return False

    await session.execute(
        text(
            "UPDATE public.pago SET estado='APROBADO',fecha_confirmacion=clock_timestamp(),"
            "mensaje_proveedor='Confirmado por SAFE_MOCK' "
            "WHERE pago_id=:id AND estado='PENDIENTE'"
        ),
        {"id": payment_id},
    )
    await create_collaborator_notification(
        session,
        collaborator_id=reservation["colaborador_id"],
        category=CollaboratorNotificationCategory.NEW_REQUEST,
        title="Nueva solicitud de servicio",
        message=(
            "Tienes una nueva solicitud de servicio. Revisa tu bandeja para ver los detalles."
        ),
        priority="ALTA",
        destination=f"/app/solicitudes/{payment['solicitud_contacto_id']}",
    )
    return False


async def simulate_marketplace_payment_event(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    active_company_id: UUID | None,
    payment_id: UUID,
    event_type: Literal["payment.succeeded", "payment.failed"],
    gateway: MockPaymentGateway,
) -> MarketplacePaymentStatusResponse:
    payment = await _load_marketplace_payment(session, payment_id)
    if payment is None or payment["proveedor"] != "SAFE_MOCK":
        raise NotFoundError("PAYMENT_NOT_FOUND", "No encontramos ese pago de prueba.")
    reservation = await _owned_reservation(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        request_id=payment["solicitud_contacto_id"],
    )
    await _require_marketplace_access(session, user_id)
    event = {
        "event_id": f"local-{uuid4().hex}",
        "type": event_type,
        "payment_id": str(payment_id),
        "amount": f"{Decimal(payment['monto']):.2f}",
        "currency": payment["moneda"].strip(),
    }
    raw_body = json.dumps(event, sort_keys=True, separators=(",", ":")).encode()
    signature = gateway.sign_webhook(raw_body)
    if not gateway.verify_webhook(raw_body, signature):
        raise UnprocessableError("PAYMENT_SIGNATURE_INVALID", "La firma mock no es válida.")
    await apply_marketplace_mock_webhook(
        session,
        event_id=event["event_id"],
        event_type=event_type,
        payment_id=payment_id,
        amount=Decimal(event["amount"]),
        currency=event["currency"],
        raw_body=raw_body,
    )
    reservation = await _owned_reservation(
        session,
        user_id=user_id,
        session_id=session_id,
        active_company_id=active_company_id,
        request_id=reservation["solicitud_contacto_id"],
    )
    return await _status_response(session, reservation=reservation, simulacion_permitida=True)
