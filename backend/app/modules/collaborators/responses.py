"""Atomic collaborator decisions for paid Marketplace requests."""

import hashlib
import json
from datetime import UTC, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.collaborators.profile import _require_own_profile
from app.modules.collaborators.request_schemas import (
    CollaboratorRequest,
    CollaboratorRequestRejectRequest,
)
from app.modules.collaborators.requests import get_own_request
from app.modules.marketplace.availability import (
    AvailabilityWindow,
    BusyInterval,
    build_service_availability,
    lock_marketplace_date,
)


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
    suffix = " FOR UPDATE" if lock else ""
    row = (
        (
            await session.execute(
                text(
                    "SELECT solicitud_contacto_id,colaborador_id,servicio_id,estado,"
                    "fecha_preferida,hora_preferida,fecha_slot_inicio,fecha_slot_fin "
                    "FROM public.solicitud_contacto WHERE solicitud_contacto_id=:request_id "
                    "AND colaborador_id=:collaborator_id" + suffix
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


async def accept_own_request(
    session: AsyncSession,
    *,
    user_id: UUID,
    request_id: UUID,
    meeting_link: str | None = None,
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

    await _require_own_profile(session, user_id)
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
    service = (
        (
            await session.execute(
                text(
                    "SELECT modalidad::text AS modalidad,duracion_estimada_minutos "
                    "FROM public.servicio_profesional WHERE servicio_id=:service_id "
                    "AND colaborador_id=:collaborator_id AND activo "
                    "AND modalidad IN ('VIRTUAL','PRESENCIAL') FOR SHARE"
                ),
                {
                    "service_id": request["servicio_id"],
                    "collaborator_id": collaborator_id,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if service is None or service["duracion_estimada_minutos"] is None:
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE",
            "El servicio ya no tiene una duración y modalidad reservables.",
        )
    if meeting_link is not None and service["modalidad"] != "VIRTUAL":
        raise UnprocessableError(
            "COLLABORATOR_MEETING_LINK_REQUIRES_VIRTUAL",
            "El enlace de reunión solo se puede guardar para citas virtuales.",
            field_errors={"enlace_reunion": ["Elige una modalidad virtual para usar este enlace."]},
        )

    timezone_name = str(collaborator["zona_horaria"] or "America/Guayaquil")
    try:
        timezone = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError as error:
        raise UnprocessableError(
            "COLLABORATOR_TIMEZONE_INVALID",
            "La zona horaria del perfil no es válida.",
        ) from error

    now = datetime.now(UTC)
    day_start = datetime.combine(booking_date, time.min, tzinfo=timezone).astimezone(UTC)
    day_end = datetime.combine(
        booking_date + timedelta(days=1), time.min, tzinfo=timezone
    ).astimezone(UTC)
    windows_result = await session.execute(
        text(
            "SELECT dia_semana,hora_inicio,hora_fin,modalidad::text AS modalidad,activo "
            "FROM public.horario_disponibilidad WHERE colaborador_id=:id AND activo"
        ),
        {"id": collaborator_id},
    )
    windows = [
        AvailabilityWindow(
            dia_semana=row["dia_semana"],
            hora_inicio=row["hora_inicio"],
            hora_fin=row["hora_fin"],
            modalidad=row["modalidad"],
            activo=row["activo"],
        )
        for row in windows_result.mappings()
    ]
    appointments = await session.execute(
        text(
            "SELECT fecha_inicio,fecha_fin FROM public.cita "
            "WHERE colaborador_id=:id AND estado<>'CANCELADA' "
            "AND fecha_inicio<:day_end AND fecha_fin>:day_start"
        ),
        {"id": collaborator_id, "day_start": day_start, "day_end": day_end},
    )
    busy = [
        BusyInterval(fecha_inicio=row["fecha_inicio"], fecha_fin=row["fecha_fin"])
        for row in appointments.mappings()
    ]
    holds = await session.execute(
        text(
            "SELECT request.fecha_slot_inicio,request.fecha_slot_fin "
            "FROM public.solicitud_contacto request "
            "WHERE request.colaborador_id=:id "
            "AND request.solicitud_contacto_id<>:request_id "
            "AND ((request.estado='PENDIENTE_PAGO' "
            "AND request.hold_expira_at>clock_timestamp()) "
            "OR (request.estado IN ('ENVIADA','ACEPTADA') AND EXISTS ("
            "SELECT 1 FROM public.pago payment "
            "WHERE payment.solicitud_contacto_id=request.solicitud_contacto_id "
            "AND payment.tipo_pago='CONTACTO_PROFESIONAL' AND payment.estado='APROBADO'))) "
            "AND request.fecha_slot_inicio<:day_end "
            "AND request.fecha_slot_fin>:day_start"
        ),
        {
            "id": collaborator_id,
            "request_id": request_id,
            "day_start": day_start,
            "day_end": day_end,
        },
    )
    busy.extend(
        BusyInterval(fecha_inicio=row["fecha_slot_inicio"], fecha_fin=row["fecha_slot_fin"])
        for row in holds.mappings()
    )
    slots = build_service_availability(
        timezone_name=timezone_name,
        duration_minutes=service["duracion_estimada_minutos"],
        service_modality=service["modalidad"],
        start_date=booking_date,
        days=1,
        now=now,
        windows=windows,
        busy_intervals=busy,
    )
    chosen = next(
        (
            slot
            for slot in slots
            if slot.fecha == booking_date
            and slot.hora_inicio == request["hora_preferida"]
            and not slot.ocupado
        ),
        None,
    )
    if chosen is None:
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE",
            "Ese horario ya no está disponible. Contacta a la empresa para acordar otro.",
        )
    expected_start = (
        datetime.combine(booking_date, chosen.hora_inicio).replace(tzinfo=timezone).astimezone(UTC)
    )
    expected_end = expected_start + timedelta(minutes=service["duracion_estimada_minutos"])
    if (
        expected_start != request["fecha_slot_inicio"]
        or expected_end != request["fecha_slot_fin"]
        or chosen.hora_fin
        != (
            datetime.combine(booking_date, chosen.hora_inicio)
            + timedelta(minutes=service["duracion_estimada_minutos"])
        ).time()
    ):
        raise ConflictError(
            "COLLABORATOR_REQUEST_SLOT_UNAVAILABLE",
            "El horario, zona o duración cambió desde que se creó la solicitud.",
        )

    await session.execute(
        text(
            "INSERT INTO public.cita "
            "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,modalidad,estado,"
            "enlace_reunion) "
            "VALUES (:request_id,:collaborator_id,:start,:end,"
            "CAST(:modality AS public.modalidad_atencion_enum),'CONFIRMADA',:meeting_link)"
        ),
        {
            "request_id": request_id,
            "collaborator_id": collaborator_id,
            "start": expected_start,
            "end": expected_end,
            "modality": service["modalidad"],
            "meeting_link": meeting_link,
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
        payment_id = approved[0]["pago_id"]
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
                "VALUES (:payment_id,:event_id,:payload_hash,'payment.refunded')"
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
                "fecha_confirmacion=clock_timestamp(),"
                "mensaje_proveedor='Reembolso simulado SAFE_MOCK' "
                "WHERE pago_id=:payment_id AND estado='APROBADO' AND proveedor='SAFE_MOCK' "
                "RETURNING pago_id"
            ),
            {"payment_id": payment_id},
        )
        if refunded is None:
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
    return await get_own_request(session, user_id, request_id)
