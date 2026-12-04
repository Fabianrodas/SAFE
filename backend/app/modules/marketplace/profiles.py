"""Public-safe profile, reviews and schedule-derived availability queries."""

import math
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, UnprocessableError
from app.modules.marketplace.availability import (
    MAX_AVAILABILITY_DAYS,
    AvailabilityWindow,
    BusyInterval,
    build_service_availability,
)
from app.modules.marketplace.schemas import (
    MarketplaceAvailabilityDay,
    MarketplaceAvailabilityResponse,
    MarketplaceAvailabilitySlot,
    MarketplaceProfileResponse,
    MarketplacePublicProfessional,
    MarketplaceReview,
    MarketplaceReviewsResponse,
    MarketplaceSchedule,
    MarketplaceService,
    MarketplaceSpecialty,
)
from app.modules.marketplace.search import (
    _FROM_PUBLIC_PROFILES,
    _public_professional,
    _require_marketplace_access,
)

DEFAULT_REVIEW_PAGE_SIZE = 6
MAX_REVIEW_PAGE_SIZE = 24
MarketplaceReviewSort = Literal["RECIENTES", "MEJOR_VALORADAS"]

_PROFILE_FIELDS = """
SELECT c.colaborador_id AS id,
       account.nombres,
       account.apellidos,
       c.area_especializacion,
       c.profesion,
       c.trabajo_actual,
       c.descripcion_profesional,
       c.modalidad_atencion::text AS modalidad_atencion,
       COALESCE(c.pais_atencion, application.pais, '') AS pais_atencion,
       COALESCE(c.ciudad_atencion, application.ciudad, '') AS ciudad_atencion,
       c.zona_horaria,
       COALESCE(c.tarifa_referencial,
           (SELECT min(service.tarifa_referencial)
            FROM public.servicio_profesional service
            WHERE service.colaborador_id=c.colaborador_id AND service.activo)
       )::double precision AS tarifa_referencial,
       COALESCE(
           c.anios_experiencia,
           (SELECT relation.anios_experiencia
            FROM public.colaborador_especialidad relation
            JOIN public.especialidad_profesional specialty
              ON specialty.especialidad_id=relation.especialidad_id AND specialty.activo
            WHERE relation.colaborador_id=c.colaborador_id
              AND relation.activo AND relation.es_principal
            ORDER BY specialty.codigo LIMIT 1),
           0
       ) AS anios_experiencia,
       c.cv_visible,
       c.cv_url,
       c.foto_perfil_url,
       c.estado_disponibilidad,
       c.visible_marketplace,
       c.estado,
       COALESCE((
           SELECT array_agg(specialty.especialidad_id ORDER BY specialty.codigo)
           FROM public.colaborador_especialidad relation
           JOIN public.especialidad_profesional specialty
             ON specialty.especialidad_id=relation.especialidad_id AND specialty.activo
           WHERE relation.colaborador_id=c.colaborador_id AND relation.activo
       ), ARRAY[]::uuid[]) AS especialidad_ids,
       (
           SELECT relation.especialidad_id
           FROM public.colaborador_especialidad relation
           JOIN public.especialidad_profesional specialty
             ON specialty.especialidad_id=relation.especialidad_id AND specialty.activo
           WHERE relation.colaborador_id=c.colaborador_id
             AND relation.activo AND relation.es_principal
           ORDER BY specialty.codigo
           LIMIT 1
       ) AS especialidad_principal_id,
       COALESCE(rating.calificacion_promedio, 0)::double precision AS calificacion_promedio,
       COALESCE(rating.cantidad_resenas, 0)::integer AS cantidad_resenas,
       EXISTS(
           SELECT 1 FROM public.servicio_profesional service
           WHERE service.colaborador_id=c.colaborador_id AND service.activo
       ) AS tiene_servicios_activos
"""


def _public_https_url(locator: str | None) -> str | None:
    """Return an absolute public HTTPS URL, never an internal storage key."""
    if not locator or not locator.strip():
        return None
    candidate = locator.strip()
    try:
        parsed = urlsplit(candidate)
        hostname = parsed.hostname
    except ValueError:
        return None
    if (
        parsed.scheme != "https"
        or not hostname
        or parsed.username is not None
        or parsed.password is not None
    ):
        return None
    return candidate


def _public_cv_url(locator: str | None, *, visible: bool) -> str | None:
    """Expose the CV URL only when publication is explicitly enabled."""
    return _public_https_url(locator) if visible else None


async def _public_profile_row(
    session: AsyncSession,
    user_id: UUID,
    professional_id: UUID,
) -> RowMapping:
    await _require_marketplace_access(session, user_id)
    result = await session.execute(
        text(_PROFILE_FIELDS + _FROM_PUBLIC_PROFILES + " AND c.colaborador_id=:professional_id"),
        {"professional_id": professional_id},
    )
    row = result.mappings().one_or_none()
    if row is None:
        raise NotFoundError(
            "MARKETPLACE_PROFESSIONAL_NOT_FOUND", "No encontramos este profesional."
        )
    return row


async def _is_own_active_collaborator_profile(
    session: AsyncSession,
    user_id: UUID,
    professional_id: UUID,
) -> bool:
    return bool(
        await session.scalar(
            text(
                "SELECT EXISTS ("
                "SELECT 1 FROM public.usuario account "
                "JOIN public.rol role ON role.rol_id=account.rol_id "
                "JOIN public.colaborador collaborator "
                "ON collaborator.usuario_id=account.usuario_id "
                "JOIN public.postulacion_profesional application "
                "ON application.postulacion_id=collaborator.postulacion_id "
                "WHERE account.usuario_id=:user_id AND role.codigo='COLABORADOR' "
                "AND role.activo AND account.estado='ACTIVO' AND account.deleted_at IS NULL "
                "AND account.correo_verificado AND collaborator.colaborador_id=:professional_id "
                "AND collaborator.estado='ACTIVO' AND application.estado='APROBADA')"
            ),
            {"user_id": user_id, "professional_id": professional_id},
        )
    )


async def get_marketplace_public_profile(
    session: AsyncSession,
    user_id: UUID,
    professional_id: UUID,
) -> MarketplaceProfileResponse:
    row = await _public_profile_row(session, user_id, professional_id)
    public_professional = _public_professional(row).model_dump()
    professional = MarketplacePublicProfessional.model_validate(
        {
            **public_professional,
            "cv_url": _public_cv_url(row["cv_url"], visible=bool(row["cv_visible"])),
            "foto_perfil_url": _public_https_url(row["foto_perfil_url"]),
        }
    )

    specialty_rows = await session.execute(
        text(
            "SELECT specialty.especialidad_id AS id,specialty.codigo,specialty.nombre,"
            "specialty.categoria FROM public.colaborador_especialidad relation "
            "JOIN public.especialidad_profesional specialty "
            "ON specialty.especialidad_id=relation.especialidad_id AND specialty.activo "
            "WHERE relation.colaborador_id=:professional_id AND relation.activo "
            "ORDER BY specialty.codigo"
        ),
        {"professional_id": professional_id},
    )
    service_rows = await session.execute(
        text(
            "SELECT servicio_id AS id,nombre,descripcion,duracion_estimada_minutos,"
            "tarifa_referencial,moneda,modalidad::text AS modalidad "
            "FROM public.servicio_profesional WHERE colaborador_id=:professional_id AND activo "
            "AND modalidad IN ('VIRTUAL','PRESENCIAL') "
            "ORDER BY nombre,servicio_id"
        ),
        {"professional_id": professional_id},
    )
    schedule_rows = await session.execute(
        text(
            "SELECT horario_id AS id,dia_semana,hora_inicio,hora_fin,"
            "COALESCE(modalidad::text,'AMBAS') AS modalidad "
            "FROM public.horario_disponibilidad "
            "WHERE colaborador_id=:professional_id AND activo "
            "ORDER BY dia_semana,hora_inicio,hora_fin,horario_id"
        ),
        {"professional_id": professional_id},
    )
    return MarketplaceProfileResponse(
        profesional=professional,
        especialidades=[
            MarketplaceSpecialty.model_validate(row) for row in specialty_rows.mappings()
        ],
        servicios=[MarketplaceService.model_validate(row) for row in service_rows.mappings()],
        horarios=[MarketplaceSchedule.model_validate(row) for row in schedule_rows.mappings()],
    )


async def list_marketplace_reviews(
    session: AsyncSession,
    user_id: UUID,
    professional_id: UUID,
    *,
    rating: int | None,
    sort: MarketplaceReviewSort,
    page: int,
    page_size: int,
) -> MarketplaceReviewsResponse:
    if not await _is_own_active_collaborator_profile(session, user_id, professional_id):
        await _public_profile_row(session, user_id, professional_id)
    params: dict[str, object] = {"professional_id": professional_id, "rating": rating}
    total = int(
        await session.scalar(
            text(
                "SELECT count(*) FROM public.resena_colaborador review "
                "JOIN public.solicitud_contacto request "
                "ON request.solicitud_contacto_id=review.solicitud_contacto_id "
                "WHERE request.colaborador_id=:professional_id "
                "AND review.estado='PUBLICADA' "
                "AND (CAST(:rating AS smallint) IS NULL "
                "OR review.calificacion=CAST(:rating AS smallint))"
            ),
            params,
        )
        or 0
    )
    total_pages = math.ceil(total / page_size) if total else 0
    current_page = min(page, total_pages) if total_pages else 0
    items: list[MarketplaceReview] = []
    if current_page:
        result = await session.execute(
            text(
                "SELECT review.resena_id AS id,"
                "COALESCE(NULLIF(company.nombre_comercial,''),company.razon_social,'Empresa') "
                "AS autor_empresa,"
                "review.calificacion,COALESCE(review.comentario,'') AS comentario,"
                "(review.created_at AT TIME ZONE 'UTC')::date AS fecha "
                "FROM public.resena_colaborador review "
                "JOIN public.solicitud_contacto request "
                "ON request.solicitud_contacto_id=review.solicitud_contacto_id "
                "JOIN public.empresa company ON company.empresa_id=request.empresa_id "
                "WHERE request.colaborador_id=:professional_id "
                "AND review.estado='PUBLICADA' "
                "AND (CAST(:rating AS smallint) IS NULL "
                "OR review.calificacion=CAST(:rating AS smallint)) "
                "ORDER BY CASE WHEN :sort='MEJOR_VALORADAS' THEN review.calificacion END DESC, "
                "review.created_at DESC,review.resena_id DESC LIMIT :limit OFFSET :offset"
            ),
            {
                **params,
                "sort": sort,
                "limit": page_size,
                "offset": (current_page - 1) * page_size,
            },
        )
        items = [MarketplaceReview.model_validate(row) for row in result.mappings()]
    return MarketplaceReviewsResponse(
        items=items,
        total=total,
        page=current_page,
        page_size=page_size,
        total_pages=total_pages,
    )


async def get_marketplace_availability(
    session: AsyncSession,
    user_id: UUID,
    professional_id: UUID,
    service_id: UUID,
    *,
    start_date: date | None,
    days: int,
) -> MarketplaceAvailabilityResponse:
    if days < 1 or days > MAX_AVAILABILITY_DAYS:
        raise UnprocessableError(
            "MARKETPLACE_AVAILABILITY_RANGE_INVALID",
            "El rango de disponibilidad debe ser de 1 a 30 días.",
        )
    profile = await _public_profile_row(session, user_id, professional_id)
    timezone_name = str(profile["zona_horaria"] or "America/Guayaquil")
    try:
        timezone = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError as error:
        raise UnprocessableError(
            "MARKETPLACE_TIMEZONE_INVALID",
            "La zona horaria de este perfil no es válida.",
        ) from error

    now = datetime.now(UTC)
    tomorrow = now.astimezone(timezone).date() + timedelta(days=1)
    effective_start = start_date or tomorrow
    if effective_start < tomorrow:
        raise UnprocessableError(
            "MARKETPLACE_AVAILABILITY_DATE_PAST",
            "Consulta fechas disponibles desde mañana en la zona horaria del profesional.",
        )

    service_row = (
        (
            await session.execute(
                text(
                    "SELECT servicio_id AS id,duracion_estimada_minutos,"
                    "modalidad::text AS modalidad FROM public.servicio_profesional "
                    "WHERE servicio_id=:service_id AND colaborador_id=:professional_id AND activo "
                    "AND modalidad IN ('VIRTUAL','PRESENCIAL')"
                ),
                {"service_id": service_id, "professional_id": professional_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if service_row is None:
        raise NotFoundError("MARKETPLACE_SERVICE_NOT_FOUND", "No encontramos este servicio activo.")

    windows_result = await session.execute(
        text(
            "SELECT dia_semana,hora_inicio,hora_fin,modalidad::text AS modalidad,activo "
            "FROM public.horario_disponibilidad WHERE colaborador_id=:professional_id AND activo"
        ),
        {"professional_id": professional_id},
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
    last_date = effective_start + timedelta(days=days - 1)
    range_start = datetime.combine(effective_start, time.min, tzinfo=timezone).astimezone(UTC)
    range_end = datetime.combine(
        last_date + timedelta(days=1), time.min, tzinfo=timezone
    ).astimezone(UTC)
    busy_result = await session.execute(
        text(
            "SELECT fecha_inicio,fecha_fin,estado FROM public.cita "
            "WHERE colaborador_id=:professional_id AND estado<>'CANCELADA' "
            "AND fecha_inicio<:range_end AND fecha_fin>:range_start"
        ),
        {
            "professional_id": professional_id,
            "range_start": range_start,
            "range_end": range_end,
        },
    )
    busy_intervals = [
        BusyInterval(
            fecha_inicio=row["fecha_inicio"],
            fecha_fin=row["fecha_fin"],
            cancelada=row["estado"] == "CANCELADA",
        )
        for row in busy_result.mappings()
    ]
    hold_result = await session.execute(
        text(
            "SELECT request.fecha_slot_inicio AS fecha_inicio,request.fecha_slot_fin AS fecha_fin "
            "FROM public.solicitud_contacto request "
            "WHERE request.colaborador_id=:professional_id "
            "AND ((request.estado='PENDIENTE_PAGO' AND request.hold_expira_at>:now) "
            "OR (request.estado IN ('ENVIADA','ACEPTADA') AND (request.monto_cotizado=0 OR EXISTS ("
            "SELECT 1 FROM public.pago payment "
            "WHERE payment.solicitud_contacto_id=request.solicitud_contacto_id "
            "AND payment.tipo_pago='CONTACTO_PROFESIONAL' AND payment.estado='APROBADO')))) "
            "AND request.fecha_slot_inicio<:range_end "
            "AND request.fecha_slot_fin>:range_start"
        ),
        {
            "professional_id": professional_id,
            "now": now,
            "range_start": range_start,
            "range_end": range_end,
        },
    )
    busy_intervals.extend(
        BusyInterval(fecha_inicio=row["fecha_inicio"], fecha_fin=row["fecha_fin"])
        for row in hold_result.mappings()
    )
    slots = build_service_availability(
        timezone_name=timezone_name,
        duration_minutes=service_row["duracion_estimada_minutos"],
        service_modality=service_row["modalidad"],
        start_date=effective_start,
        days=days,
        now=now,
        windows=windows,
        busy_intervals=busy_intervals,
    )

    slots_by_date: dict[date, list[MarketplaceAvailabilitySlot]] = {}
    for slot in slots:
        slots_by_date.setdefault(slot.fecha, []).append(
            MarketplaceAvailabilitySlot(
                hora_inicio=slot.hora_inicio,
                hora_fin=slot.hora_fin,
                ocupado=slot.ocupado,
            )
        )
    days_with_availability = [
        MarketplaceAvailabilityDay(fecha=slot_date, slots=day_slots)
        for slot_date, day_slots in sorted(slots_by_date.items())
        if any(not slot.ocupado for slot in day_slots)
    ]
    return MarketplaceAvailabilityResponse(
        zona_horaria=timezone_name,
        fecha_desde=effective_start,
        fecha_hasta=last_date,
        dias=days_with_availability,
    )
