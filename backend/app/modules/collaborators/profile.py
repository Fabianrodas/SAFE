"""Use cases for the profile owned by the authenticated collaborator."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, cast
from uuid import UUID

from sqlalchemy import column, func, table, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    UnauthenticatedError,
    UnprocessableError,
)
from app.modules.collaborators.availability import (
    ScheduleWindow,
    schedule_signature,
    validate_availability,
)
from app.modules.collaborators.schemas import (
    CollaboratorProfilePatchRequest,
    CollaboratorProfileResponse,
    CollaboratorScheduleRequest,
)
from app.modules.collaborators.specialties import get_specialty_context, replace_specialty_set

_ACTOR_ROLE = text(
    "SELECT r.codigo AS role FROM public.usuario u "
    "JOIN public.rol r USING (rol_id) "
    "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL AND r.activo"
)

_OWN_PROFILE = text(
    """
    SELECT c.colaborador_id AS id, u.usuario_id AS user_id,
           u.nombres, u.apellidos, u.correo, u.telefono, u.pais, u.ciudad,
           c.area_especializacion, c.profesion, c.trabajo_actual,
           c.descripcion_profesional, c.modalidad_atencion::text AS modalidad_atencion,
           c.pais_atencion, c.ciudad_atencion, c.zona_horaria,
           c.tarifa_referencial, c.anios_experiencia, c.cv_url IS NOT NULL AS cv_presente,
           c.cv_visible,
           c.estado_disponibilidad,c.visible_marketplace,c.numero_licencia,c.entidad_emisora,
           c.archivo_credencial_url IS NOT NULL AS credencial_presente,
           c.availability_version AS disponibilidad_version
    FROM public.usuario u
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.codigo='COLABORADOR' AND r.activo
    JOIN public.colaborador c ON c.usuario_id=u.usuario_id AND c.estado='ACTIVO'
    JOIN public.postulacion_profesional p
      ON p.postulacion_id=c.postulacion_id AND p.estado='APROBADA'
    WHERE u.usuario_id=:user_id AND u.estado='ACTIVO'
      AND u.deleted_at IS NULL AND u.correo_verificado=true
    """
)

_UPDATE_USER_COLUMNS = {
    "nombres": "nombres",
    "apellidos": "apellidos",
    "telefono": "telefono",
    "pais": "pais",
    "ciudad": "ciudad",
}
_UPDATE_COLLABORATOR_COLUMNS = {
    "area_especializacion": "area_especializacion",
    "profesion": "profesion",
    "trabajo_actual": "trabajo_actual",
    "descripcion_profesional": "descripcion_profesional",
    "modalidad_atencion": "modalidad_atencion",
    "pais_atencion": "pais_atencion",
    "ciudad_atencion": "ciudad_atencion",
    "zona_horaria": "zona_horaria",
    "tarifa_referencial": "tarifa_referencial",
    "anios_experiencia": "anios_experiencia",
    "numero_licencia": "numero_licencia",
    "entidad_emisora": "entidad_emisora",
    "estado_disponibilidad": "estado_disponibilidad",
}
_USER_TABLE = table(
    "usuario",
    column("usuario_id"),
    column("nombres"),
    column("apellidos"),
    column("telefono"),
    column("pais"),
    column("ciudad"),
    column("updated_at"),
    schema="public",
)
_COLLABORATOR_TABLE = table(
    "colaborador",
    column("usuario_id"),
    column("estado"),
    column("area_especializacion"),
    column("profesion"),
    column("trabajo_actual"),
    column("descripcion_profesional"),
    column("modalidad_atencion"),
    column("pais_atencion"),
    column("ciudad_atencion"),
    column("zona_horaria"),
    column("tarifa_referencial"),
    column("anios_experiencia"),
    column("numero_licencia"),
    column("entidad_emisora"),
    column("estado_disponibilidad"),
    column("visible_marketplace"),
    column("availability_version"),
    column("updated_at"),
    schema="public",
)


def _audit_value(value: object) -> object:
    return format(value, "f") if isinstance(value, Decimal) else value


async def _require_own_profile(
    session: AsyncSession, user_id: UUID, *, lock: bool = False
) -> dict[str, Any]:
    role = await session.scalar(_ACTOR_ROLE, {"user_id": user_id})
    if role is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesión para continuar.")
    if role != "COLABORADOR":
        raise ForbiddenError(
            "COLLABORATOR_REQUIRED", "Solo una cuenta Colaborador puede administrar su perfil."
        )

    statement = _OWN_PROFILE
    if lock:
        statement = text(f"{_OWN_PROFILE.text.rstrip()} FOR UPDATE OF u,c")
    row = (await session.execute(statement, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise ForbiddenError(
            "COLLABORATOR_PROFILE_UNAVAILABLE",
            "El perfil de colaborador no está disponible para esta cuenta.",
        )
    return dict(row)


async def own_collaborator_id(session: AsyncSession, user_id: UUID) -> UUID:
    """Id del colaborador de la cuenta; falla igual que el resto del perfil propio."""
    return cast(UUID, (await _require_own_profile(session, user_id))["id"])


async def get_own_collaborator_profile(
    session: AsyncSession, user_id: UUID
) -> CollaboratorProfileResponse:
    row = await _require_own_profile(session, user_id)
    row.update(await get_specialty_context(session, row["id"]))
    row["horarios_disponibilidad"] = await get_own_schedule_rows(session, row["id"])
    return CollaboratorProfileResponse.model_validate(row)


async def get_own_schedule_rows(
    session: AsyncSession, collaborator_id: UUID
) -> list[dict[str, Any]]:
    rows = (
        (
            await session.execute(
                text(
                    "SELECT horario_id AS id,colaborador_id,dia_semana,hora_inicio,hora_fin,"
                    "modalidad::text AS modalidad,activo FROM public.horario_disponibilidad "
                    "WHERE colaborador_id=:id AND activo ORDER BY dia_semana,hora_inicio,horario_id"
                ),
                {"id": collaborator_id},
            )
        )
        .mappings()
        .all()
    )
    return [dict(row) for row in rows]


def _to_owned_window(row: dict[str, Any]) -> ScheduleWindow:
    return ScheduleWindow(
        id=row["id"],
        dia_semana=row["dia_semana"],
        hora_inicio=row["hora_inicio"],
        hora_fin=row["hora_fin"],
        modalidad=row["modalidad"],
    )


def _to_requested_windows(
    requested: list[CollaboratorScheduleRequest], current_rows: list[dict[str, Any]]
) -> list[ScheduleWindow]:
    current_by_id = {row["id"]: row for row in current_rows}
    windows: list[ScheduleWindow] = []
    for item in requested:
        previous = current_by_id.get(item.id) if item.id is not None else None
        start = time.fromisoformat(item.hora_inicio)
        end = time.fromisoformat(item.hora_fin)
        if previous is not None:
            if item.hora_inicio == previous["hora_inicio"].strftime("%H:%M"):
                start = previous["hora_inicio"]
            if item.hora_fin == previous["hora_fin"].strftime("%H:%M"):
                end = previous["hora_fin"]
        windows.append(
            ScheduleWindow(
                id=item.id,
                dia_semana=item.dia_semana,
                hora_inicio=start,
                hora_fin=end,
                modalidad=item.modalidad,
            )
        )
    return windows


async def _replace_schedule(
    session: AsyncSession,
    *,
    collaborator_id: UUID,
    actor_id: UUID,
    current_rows: list[dict[str, Any]],
    requested_windows: list[ScheduleWindow],
) -> None:
    current_by_id = {row["id"]: row for row in current_rows}
    if any(
        window.id is not None and window.id not in current_by_id for window in requested_windows
    ):
        raise UnprocessableError(
            "SCHEDULE_ID_INVALID", "Uno de los bloques ya no está disponible para editar."
        )

    before = [
        {
            "id": str(row["id"]),
            "dia_semana": row["dia_semana"],
            "hora_inicio": row["hora_inicio"].isoformat(),
            "hora_fin": row["hora_fin"].isoformat(),
            "modalidad": row["modalidad"],
        }
        for row in current_rows
    ]
    await session.execute(
        text(
            "UPDATE public.horario_disponibilidad SET activo=false "
            "WHERE colaborador_id=:id AND activo"
        ),
        {"id": collaborator_id},
    )
    after: list[dict[str, Any]] = []
    for window in requested_windows:
        values = {
            "collaborator": collaborator_id,
            "day": window.dia_semana,
            "start": window.hora_inicio,
            "end": window.hora_fin,
            "mode": window.modalidad,
        }
        if window.id is None:
            row_id = await session.scalar(
                text(
                    "INSERT INTO public.horario_disponibilidad "
                    "(colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad,activo) "
                    "VALUES (:collaborator,:day,:start,:end,"
                    "CAST(:mode AS public.modalidad_atencion_enum),true) "
                    "RETURNING horario_id"
                ),
                values,
            )
        else:
            row_id = window.id
            await session.execute(
                text(
                    "UPDATE public.horario_disponibilidad SET dia_semana=:day,hora_inicio=:start,"
                    "hora_fin=:end,modalidad="
                    "CAST(:mode AS public.modalidad_atencion_enum),activo=true "
                    "WHERE horario_id=:schedule_id AND colaborador_id=:collaborator"
                ),
                {**values, "schedule_id": window.id},
            )
        after.append(
            {
                "id": str(row_id),
                "dia_semana": window.dia_semana,
                "hora_inicio": window.hora_inicio.isoformat(),
                "hora_fin": window.hora_fin.isoformat(),
                "modalidad": window.modalidad,
            }
        )
    await record_change(
        session,
        table="colaborador",
        record_id=collaborator_id,
        actor_id=actor_id,
        action="UPDATE",
        before={"horarios_disponibilidad": before},
        after={"horarios_disponibilidad": after},
    )


async def update_own_collaborator_profile(
    session: AsyncSession, user_id: UUID, payload: CollaboratorProfilePatchRequest
) -> CollaboratorProfileResponse:
    current = await _require_own_profile(session, user_id, lock=True)
    updates = payload.model_dump(exclude_unset=True)
    updates.pop("especialidades", None)
    updates.pop("horarios_disponibilidad", None)
    requested_windows = payload.horarios_disponibilidad
    expected_availability_version = updates.pop("disponibilidad_version", None)
    requested_availability_state = updates.get("estado_disponibilidad")
    if {"numero_licencia", "entidad_emisora"}.intersection(updates):
        number = updates.get("numero_licencia", current["numero_licencia"])
        issuer = updates.get("entidad_emisora", current["entidad_emisora"])
        if bool(number) != bool(issuer):
            raise UnprocessableError(
                "CREDENTIAL_INCOMPLETE", "Indica el número de licencia y su entidad emisora juntos."
            )
    user_updates = {
        key: updates[key]
        for key in _UPDATE_USER_COLUMNS
        if key in updates and updates[key] != current[key]
    }
    collaborator_updates = {
        key: updates[key]
        for key in _UPDATE_COLLABORATOR_COLUMNS
        if key in updates and updates[key] != current[key]
    }

    availability_requested = expected_availability_version is not None
    current_windows: list[dict[str, Any]] = []
    proposed_windows: list[ScheduleWindow] | None = None
    availability_changed = False
    if availability_requested:
        current_windows = await get_own_schedule_rows(session, current["id"])
        target_modality = str(updates.get("modalidad_atencion", current["modalidad_atencion"]))
        target_timezone = str(updates.get("zona_horaria", current["zona_horaria"]))
        proposed_windows = (
            _to_requested_windows(requested_windows, current_windows)
            if requested_windows is not None
            else [_to_owned_window(row) for row in current_windows]
        )
        validate_availability(
            timezone_name=target_timezone,
            profile_modality=target_modality,
            windows=proposed_windows,
        )
        valid_ids = {row["id"] for row in current_windows}
        if any(window.id is not None and window.id not in valid_ids for window in proposed_windows):
            raise UnprocessableError(
                "SCHEDULE_ID_INVALID", "Uno de los bloques ya no está disponible para editar."
            )
        same_schedule = schedule_signature(proposed_windows) == schedule_signature(
            [_to_owned_window(row) for row in current_windows]
        )
        same_availability = (
            target_modality == current["modalidad_atencion"]
            and target_timezone == current["zona_horaria"]
            and same_schedule
        )
        current_version = int(current["disponibilidad_version"])
        if expected_availability_version != current_version and not same_availability:
            raise ConflictError(
                "AVAILABILITY_VERSION_CONFLICT",
                "La disponibilidad cambió en otra sesión. Recarga el perfil antes de guardar.",
            )
        availability_changed = not same_availability
        if availability_changed:
            collaborator_updates["availability_version"] = current_version + 1

    if requested_availability_state is not None:
        if requested_availability_state == "DISPONIBLE":
            schedule_windows = proposed_windows
            if schedule_windows is None:
                current_windows = await get_own_schedule_rows(session, current["id"])
                schedule_windows = [_to_owned_window(row) for row in current_windows]
            if not schedule_windows:
                raise UnprocessableError(
                    "COLLABORATOR_AVAILABILITY_REQUIRED",
                    "Configura al menos un horario antes de recibir solicitudes.",
                )
            active_services = (
                await session.execute(
                    text(
                        "SELECT duracion_estimada_minutos,modalidad::text AS modalidad "
                        "FROM public.servicio_profesional "
                        "WHERE colaborador_id=:collaborator_id AND activo"
                    ),
                    {"collaborator_id": current["id"]},
                )
            ).mappings()
            services = list(active_services)
            if not services:
                raise UnprocessableError(
                    "COLLABORATOR_SERVICE_REQUIRED",
                    "Activa al menos un servicio antes de recibir solicitudes.",
                )
            has_bookable_service = any(
                service["duracion_estimada_minutos"] is not None
                and service["modalidad"] in ("VIRTUAL", "PRESENCIAL")
                and any(
                    window.modalidad in (None, "AMBAS", service["modalidad"])
                    and (
                        datetime.combine(date.min, window.hora_fin)
                        - datetime.combine(date.min, window.hora_inicio)
                    ).total_seconds()
                    >= service["duracion_estimada_minutos"] * 60
                    for window in schedule_windows
                )
                for service in services
            )
            if not has_bookable_service:
                raise UnprocessableError(
                    "COLLABORATOR_BOOKABLE_SERVICE_REQUIRED",
                    "Ajusta la modalidad y duración de tus horarios para que al menos uno coincida "
                    "con un servicio activo.",
                )
        collaborator_updates["visible_marketplace"] = requested_availability_state == "DISPONIBLE"

    if (
        availability_requested
        and requested_availability_state != "DISPONIBLE"
        and not proposed_windows
        and (current["estado_disponibilidad"] != "NO_DISPONIBLE" or current["visible_marketplace"])
    ):
        collaborator_updates["estado_disponibilidad"] = "NO_DISPONIBLE"
        collaborator_updates["visible_marketplace"] = False

    if user_updates:
        await session.execute(
            update(_USER_TABLE)
            .where(_USER_TABLE.c.usuario_id == user_id)
            .values(**user_updates, updated_at=func.now())
        )
        await record_change(
            session,
            table="usuario",
            record_id=user_id,
            action="UPDATE",
            actor_id=user_id,
            before={key: _audit_value(current[key]) for key in user_updates},
            after={key: _audit_value(value) for key, value in user_updates.items()},
        )

    if collaborator_updates:
        await session.execute(
            update(_COLLABORATOR_TABLE)
            .where(
                _COLLABORATOR_TABLE.c.usuario_id == user_id,
                _COLLABORATOR_TABLE.c.estado == "ACTIVO",
            )
            .values(**collaborator_updates, updated_at=func.now())
        )
        await record_change(
            session,
            table="colaborador",
            record_id=current["id"],
            action="UPDATE",
            actor_id=user_id,
            before={
                key: _audit_value(
                    current["disponibilidad_version"]
                    if key == "availability_version"
                    else current[key]
                )
                for key in collaborator_updates
            },
            after={key: _audit_value(value) for key, value in collaborator_updates.items()},
        )

    if availability_changed and proposed_windows is not None:
        await _replace_schedule(
            session,
            collaborator_id=current["id"],
            actor_id=user_id,
            current_rows=current_windows,
            requested_windows=proposed_windows,
        )

    if payload.especialidades is not None:
        await replace_specialty_set(session, current["id"], user_id, payload.especialidades)

    return await get_own_collaborator_profile(session, user_id)
