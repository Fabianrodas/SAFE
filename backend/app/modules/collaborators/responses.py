"""Atomic collaborator decisions for paid Marketplace requests."""

from datetime import UTC, datetime
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.collaborators.profile import _require_own_profile
from app.modules.collaborators.request_schemas import (
    CollaboratorRequest,
    CollaboratorRequestCancelRequest,
    CollaboratorRequestRejectRequest,
)
from app.modules.collaborators.requests import get_own_request
from app.modules.marketplace.availability import (
    lock_marketplace_date,
)
from app.modules.marketplace.refunds import refund_safe_mock_marketplace_payment
from app.modules.marketplace.request_events import RequestEvent, notify_request_event


def _not_actionable() -> ConflictError:
    return ConflictError(
        "COLLABORATOR_REQUEST_ALREADY_RESPONDED",
        "Esta solicitud ya fue respondida o no está disponible para responder.",
    )


async def _request_row(
    session: AsyncSession,
    *,
    request_id: UUID,
    collaborator_id: UUID,
    lock: bool,
) -> dict[str, Any]:
    suffix = " FOR UPDATE OF request" if lock else ""
    row = (
        (
            await session.execute(
                text(
                    "SELECT request.solicitud_contacto_id,request.colaborador_id,"
                    "request.servicio_id,"
                    "request.estado,request.fecha_preferida,request.hora_preferida,"
                    "COALESCE(request.respuesta_expira_at,request.created_at+interval '48 hours') "
                    "AS respuesta_expira_at,"
                    "request.fecha_slot_inicio,request.fecha_slot_fin,request.monto_cotizado,"
                    "COALESCE(request.duracion_cotizada_minutos,service.duracion_estimada_minutos) "
                    "AS duracion_estimada_minutos,"
                    "COALESCE(request.modalidad_cotizada::text,service.modalidad::text) "
                    "AS modalidad,"
                    "COALESCE(request.zona_horaria_cotizada,professional.zona_horaria,"
                    "'America/Guayaquil') AS zona_horaria "
                    "FROM public.solicitud_contacto request "
                    "LEFT JOIN public.servicio_profesional service "
                    "ON service.servicio_id=request.servicio_id "
                    "JOIN public.colaborador professional "
                    "ON professional.colaborador_id=request.colaborador_id "
                    "WHERE request.solicitud_contacto_id=:request_id "
                    "AND request.colaborador_id=:collaborator_id" + suffix
                ),
                {"request_id": request_id, "collaborator_id": collaborator_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("COLLABORATOR_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    return dict(row)


def _require_actionable(row: dict[str, Any]) -> None:
    if row["estado"] != "ENVIADA":
        raise _not_actionable()
    if row["respuesta_expira_at"] <= datetime.now(UTC):
        raise ConflictError(
            "COLLABORATOR_REQUEST_EXPIRED",
            "El plazo para responder venció. La solicitud ya no está disponible.",
        )


async def accept_own_request(
    session: AsyncSession,
    *,
    user_id: UUID,
    request_id: UUID,
    meeting_link: str | None = None,
    meeting_location: str | None = None,
) -> CollaboratorRequest:
    profile = await _require_own_profile(session, user_id)
    collaborator_id = profile["id"]
    snapshot = await _request_row(
        session,
        request_id=request_id,
        collaborator_id=collaborator_id,
        lock=False,
    )
    _require_actionable(snapshot)
    booking_date = snapshot["fecha_preferida"]
    if (
        booking_date is None
        or snapshot["hora_preferida"] is None
        or snapshot["fecha_slot_inicio"] is None
        or snapshot["fecha_slot_fin"] is None
        or snapshot["servicio_id"] is None
    ):
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE",
            "La solicitud no conserva un horario que pueda confirmarse.",
        )

    await lock_marketplace_date(session, collaborator_id=collaborator_id, booking_date=booking_date)
    request = await _request_row(
        session,
        request_id=request_id,
        collaborator_id=collaborator_id,
        lock=True,
    )
    _require_actionable(request)
    if (
        request["fecha_preferida"] != booking_date
        or request["hora_preferida"] != snapshot["hora_preferida"]
        or request["fecha_slot_inicio"] != snapshot["fecha_slot_inicio"]
        or request["fecha_slot_fin"] != snapshot["fecha_slot_fin"]
    ):
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_CHANGED",
            "El horario de esta solicitud cambió. Recarga e inténtalo de nuevo.",
        )

    collaborator = (
        (
            await session.execute(
                text(
                    "SELECT zona_horaria FROM public.colaborador "
                    "WHERE colaborador_id=:id AND estado='ACTIVO' FOR SHARE"
                ),
                {"id": collaborator_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if collaborator is None:
        raise ConflictError(
            "COLLABORATOR_PROFILE_UNAVAILABLE",
            "El perfil ya no está disponible para confirmar esta solicitud.",
        )
    duration = request["duracion_estimada_minutos"]
    modality = request["modalidad"]
    if duration is None or modality not in ("VIRTUAL", "PRESENCIAL"):
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE",
            "Esta solicitud antigua no conserva la duración y modalidad necesarias para confirmar.",
        )
    if meeting_link is not None and modality != "VIRTUAL":
        raise UnprocessableError(
            "COLLABORATOR_MEETING_LINK_REQUIRES_VIRTUAL",
            "El enlace de reunión solo se puede guardar para citas virtuales.",
            field_errors={"enlace_reunion": ["Elige una modalidad virtual para usar este enlace."]},
        )
    if meeting_location is not None and modality != "PRESENCIAL":
        raise UnprocessableError(
            "COLLABORATOR_MEETING_LOCATION_REQUIRES_IN_PERSON",
            "El lugar de encuentro solo se puede guardar para citas presenciales.",
            field_errors={"ubicacion": ["Elige una modalidad presencial para indicar un lugar."]},
        )
    if modality == "PRESENCIAL" and not meeting_location:
        raise UnprocessableError(
            "COLLABORATOR_MEETING_LOCATION_REQUIRED",
            "Indica el lugar donde se realizará la cita presencial.",
            field_errors={"ubicacion": ["Ingresa una dirección o lugar de encuentro."]},
        )
    timezone_name = str(
        request["zona_horaria"] or collaborator["zona_horaria"] or "America/Guayaquil"
    )
    try:
        ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError as error:
        raise UnprocessableError(
            "COLLABORATOR_TIMEZONE_INVALID",
            "La zona horaria del perfil no es válida.",
        ) from error

    slot_start = request["fecha_slot_inicio"]
    slot_end = request["fecha_slot_fin"]
    if slot_start <= datetime.now(UTC):
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE",
            "La fecha preferida ya pasó. Rechaza la solicitud para liberar el turno.",
        )

    appointment_conflict = await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.cita appointment "
            "WHERE appointment.colaborador_id=:collaborator_id "
            "AND appointment.solicitud_contacto_id<>:request_id "
            "AND appointment.estado<>'CANCELADA' "
            "AND appointment.fecha_inicio<:slot_end AND appointment.fecha_fin>:slot_start)"
        ),
        {
            "collaborator_id": collaborator_id,
            "request_id": request_id,
            "slot_start": slot_start,
            "slot_end": slot_end,
        },
    )
    request_conflict = await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.solicitud_contacto other "
            "WHERE other.colaborador_id=:collaborator_id "
            "AND other.solicitud_contacto_id<>:request_id "
            "AND other.fecha_slot_inicio<:slot_end AND other.fecha_slot_fin>:slot_start "
            "AND ((other.estado='PENDIENTE_PAGO' "
            "AND other.hold_expira_at>clock_timestamp()) "
            "OR (other.estado IN ('ENVIADA','ACEPTADA') AND (other.monto_cotizado=0 OR EXISTS ("
            "SELECT 1 FROM public.pago payment "
            "WHERE payment.solicitud_contacto_id=other.solicitud_contacto_id "
            "AND payment.tipo_pago='CONTACTO_PROFESIONAL' AND payment.estado='APROBADO')))))"
        ),
        {
            "collaborator_id": collaborator_id,
            "request_id": request_id,
            "slot_start": slot_start,
            "slot_end": slot_end,
        },
    )
    if appointment_conflict or request_conflict:
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE",
            "Ese horario ya está ocupado. Contacta a la empresa para acordar otro.",
        )

    if request["monto_cotizado"] is not None and request["monto_cotizado"] > 0:
        paid = await session.scalar(
            text(
                "SELECT EXISTS(SELECT 1 FROM public.pago payment "
                "WHERE payment.solicitud_contacto_id=:request_id "
                "AND payment.tipo_pago='CONTACTO_PROFESIONAL' AND payment.estado='APROBADO')"
            ),
            {"request_id": request_id},
        )
        if not paid:
            raise ConflictError(
                "COLLABORATOR_REQUEST_PAYMENT_REQUIRED",
                "La empresa aún no tiene un pago confirmado para esta solicitud.",
            )

    await session.execute(
        text(
            "INSERT INTO public.cita "
            "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,zona_horaria,"
            "modalidad,estado,enlace_reunion,ubicacion) "
            "VALUES (:request_id,:collaborator_id,:start,:end,:timezone,"
            "CAST(:modality AS public.modalidad_atencion_enum),'CONFIRMADA',"
            ":meeting_link,:location)"
        ),
        {
            "request_id": request_id,
            "collaborator_id": collaborator_id,
            "start": slot_start,
            "end": slot_end,
            "timezone": timezone_name,
            "modality": modality,
            "meeting_link": meeting_link,
            "location": meeting_location,
        },
    )
    updated = await session.scalar(
        text(
            "UPDATE public.solicitud_contacto SET estado='CONTACTO_LIBERADO',"
            "fecha_respuesta=clock_timestamp(),contacto_liberado_at=clock_timestamp() "
            "WHERE solicitud_contacto_id=:request_id AND colaborador_id=:collaborator_id "
            "AND estado='ENVIADA' RETURNING solicitud_contacto_id"
        ),
        {"request_id": request_id, "collaborator_id": collaborator_id},
    )
    if updated is None:
        raise _not_actionable()
    await notify_request_event(
        session, request_id=request_id, event=RequestEvent.REQUEST_ACCEPTED, recipient="company"
    )
    return await get_own_request(session, user_id, request_id)


async def reject_own_request(
    session: AsyncSession,
    *,
    user_id: UUID,
    request_id: UUID,
    payload: CollaboratorRequestRejectRequest,
    environment: str,
) -> CollaboratorRequest:
    profile = await _require_own_profile(session, user_id)
    collaborator_id = profile["id"]
    snapshot = await _request_row(
        session,
        request_id=request_id,
        collaborator_id=collaborator_id,
        lock=False,
    )
    _require_actionable(snapshot)
    if snapshot["fecha_preferida"] is not None:
        await lock_marketplace_date(
            session,
            collaborator_id=collaborator_id,
            booking_date=snapshot["fecha_preferida"],
        )
    # Follow the payment webhook's payment -> request lock order to avoid a
    # deadlock when a duplicate provider event races with a collaborator reply.
    payments = (
        (
            await session.execute(
                text(
                    "SELECT pago_id,estado,proveedor FROM public.pago "
                    "WHERE solicitud_contacto_id=:request_id "
                    "AND tipo_pago='CONTACTO_PROFESIONAL' ORDER BY pago_id FOR UPDATE"
                ),
                {"request_id": request_id},
            )
        )
        .mappings()
        .all()
    )
    request = await _request_row(
        session,
        request_id=request_id,
        collaborator_id=collaborator_id,
        lock=True,
    )
    _require_actionable(request)
    if any(payment["estado"] == "PENDIENTE" for payment in payments):
        raise ConflictError(
            "COLLABORATOR_REQUEST_PAYMENT_NOT_REFUNDABLE",
            "El pago aún está pendiente. Espera su confirmación antes de responder.",
        )
    approved = [payment for payment in payments if payment["estado"] == "APROBADO"]
    refund_disallowed = bool(approved) and (
        approved[0]["proveedor"] != "SAFE_MOCK" or environment not in ("local", "test")
    )
    if len(approved) > 1 or refund_disallowed:
        raise ConflictError(
            "COLLABORATOR_REQUEST_PAYMENT_NOT_REFUNDABLE",
            "No podemos rechazar esta solicitud hasta resolver su reembolso de forma segura.",
        )

    if approved:
        refunded = await refund_safe_mock_marketplace_payment(
            session,
            payment_id=approved[0]["pago_id"],
            request_id=request_id,
            environment=environment,
            reason="Reembolso simulado SAFE_MOCK por rechazo del profesional",
        )
        if not refunded:
            raise ConflictError(
                "COLLABORATOR_REQUEST_PAYMENT_NOT_REFUNDABLE",
                "El pago cambió mientras procesábamos el rechazo. Recarga e inténtalo de nuevo.",
            )

    rejected = await session.scalar(
        text(
            "UPDATE public.solicitud_contacto SET estado='RECHAZADA',motivo_rechazo=:reason,"
            "fecha_respuesta=clock_timestamp() WHERE solicitud_contacto_id=:request_id "
            "AND colaborador_id=:collaborator_id AND estado='ENVIADA' "
            "RETURNING solicitud_contacto_id"
        ),
        {
            "request_id": request_id,
            "collaborator_id": collaborator_id,
            "reason": payload.motivo,
        },
    )
    if rejected is None:
        raise _not_actionable()
    await notify_request_event(
        session, request_id=request_id, event=RequestEvent.REQUEST_REJECTED, recipient="company"
    )
    return await get_own_request(session, user_id, request_id)


async def complete_own_request(
    session: AsyncSession,
    *,
    user_id: UUID,
    request_id: UUID,
) -> CollaboratorRequest:
    """Complete a released request after its confirmed appointment has ended."""
    profile = await _require_own_profile(session, user_id)
    request = (
        (
            await session.execute(
                text(
                    "SELECT estado FROM public.solicitud_contacto "
                    "WHERE solicitud_contacto_id=:request_id AND colaborador_id=:collaborator_id "
                    "FOR UPDATE"
                ),
                {"request_id": request_id, "collaborator_id": profile["id"]},
            )
        )
        .mappings()
        .one_or_none()
    )
    if request is None:
        raise NotFoundError("COLLABORATOR_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    appointment = (
        (
            await session.execute(
                text(
                    "SELECT cita_id,estado,fecha_fin<=clock_timestamp() AS appointment_ended "
                    "FROM public.cita WHERE solicitud_contacto_id=:request_id FOR UPDATE"
                ),
                {"request_id": request_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if (
        request["estado"] != "CONTACTO_LIBERADO"
        or appointment is None
        or appointment["estado"] != "CONFIRMADA"
    ):
        raise ConflictError(
            "COLLABORATOR_REQUEST_NOT_COMPLETABLE",
            "Solo puedes finalizar una solicitud con cita confirmada y contacto liberado.",
        )
    if not appointment["appointment_ended"]:
        raise ConflictError(
            "COLLABORATOR_APPOINTMENT_NOT_ENDED",
            "Podrás marcar el servicio como completado cuando termine la cita.",
        )

    await session.execute(
        text(
            "UPDATE public.cita SET estado='COMPLETADA',updated_at=clock_timestamp() "
            "WHERE cita_id=:appointment_id AND estado='CONFIRMADA'"
        ),
        {"appointment_id": appointment["cita_id"]},
    )
    await session.execute(
        text(
            "UPDATE public.solicitud_contacto SET estado='FINALIZADA',"
            "updated_at=clock_timestamp() WHERE solicitud_contacto_id=:request_id "
            "AND colaborador_id=:collaborator_id AND estado='CONTACTO_LIBERADO'"
        ),
        {"request_id": request_id, "collaborator_id": profile["id"]},
    )
    await notify_request_event(
        session,
        request_id=request_id,
        event=RequestEvent.APPOINTMENT_COMPLETED,
        recipient="company",
    )
    return await get_own_request(session, user_id, request_id)


async def cancel_own_appointment(
    session: AsyncSession,
    *,
    user_id: UUID,
    request_id: UUID,
    payload: CollaboratorRequestCancelRequest,
) -> CollaboratorRequest:
    """Cancel a future appointment after contact has already been delivered."""
    profile = await _require_own_profile(session, user_id)
    request = (
        (
            await session.execute(
                text(
                    "SELECT estado,contacto_liberado_at FROM public.solicitud_contacto "
                    "WHERE solicitud_contacto_id=:request_id "
                    "AND colaborador_id=:collaborator_id FOR UPDATE"
                ),
                {"request_id": request_id, "collaborator_id": profile["id"]},
            )
        )
        .mappings()
        .one_or_none()
    )
    if request is None:
        raise NotFoundError("COLLABORATOR_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    if request["estado"] != "CONTACTO_LIBERADO" or request["contacto_liberado_at"] is None:
        raise ConflictError(
            "COLLABORATOR_REQUEST_NOT_CANCELLABLE",
            "Solo puedes cancelar una cita después de que el contacto se haya liberado.",
        )
    appointment = (
        (
            await session.execute(
                text(
                    "SELECT cita_id,estado,fecha_inicio FROM public.cita "
                    "WHERE solicitud_contacto_id=:request_id "
                    "AND colaborador_id=:collaborator_id FOR UPDATE"
                ),
                {"request_id": request_id, "collaborator_id": profile["id"]},
            )
        )
        .mappings()
        .one_or_none()
    )
    if (
        appointment is None
        or appointment["estado"] != "CONFIRMADA"
        or appointment["fecha_inicio"] <= datetime.now(UTC)
    ):
        raise ConflictError(
            "COLLABORATOR_APPOINTMENT_NOT_CANCELLABLE",
            "Solo puedes cancelar una cita confirmada que todavía no ha comenzado.",
        )

    cancelled_appointment = await session.scalar(
        text(
            "UPDATE public.cita SET estado='CANCELADA',motivo_cancelacion=:reason,"
            "cancelado_por_usuario_id=:user_id,cancelada_en=clock_timestamp(),"
            "updated_at=clock_timestamp() WHERE cita_id=:appointment_id "
            "AND colaborador_id=:collaborator_id AND estado='CONFIRMADA' "
            "RETURNING cita_id"
        ),
        {
            "reason": payload.motivo,
            "user_id": user_id,
            "appointment_id": appointment["cita_id"],
            "collaborator_id": profile["id"],
        },
    )
    if cancelled_appointment is None:
        raise ConflictError(
            "COLLABORATOR_APPOINTMENT_NOT_CANCELLABLE",
            "La cita cambió mientras se procesaba la cancelación. Recarga e inténtalo de nuevo.",
        )
    await session.execute(
        text(
            "UPDATE public.cita_reprogramacion SET estado='RECHAZADA',"
            "resuelto_por_usuario_id=:user_id,resuelto_en=clock_timestamp() "
            "WHERE cita_id=:appointment_id AND estado='PENDIENTE'"
        ),
        {"user_id": user_id, "appointment_id": appointment["cita_id"]},
    )
    await session.execute(
        text(
            "UPDATE public.solicitud_contacto SET estado='CANCELADA',"
            "motivo_cancelacion=:reason,cancelada_por_usuario_id=:user_id,"
            "cancelada_en=clock_timestamp(),fecha_respuesta=COALESCE(fecha_respuesta,"
            "clock_timestamp()),updated_at=clock_timestamp() "
            "WHERE solicitud_contacto_id=:request_id AND colaborador_id=:collaborator_id "
            "AND estado='CONTACTO_LIBERADO'"
        ),
        {
            "reason": payload.motivo,
            "user_id": user_id,
            "request_id": request_id,
            "collaborator_id": profile["id"],
        },
    )
    await notify_request_event(
        session,
        request_id=request_id,
        event=RequestEvent.APPOINTMENT_CANCELLED,
        recipient="company",
    )
    return await get_own_request(session, user_id, request_id)
