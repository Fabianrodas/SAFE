"""Solicitudes de eliminación de cuenta revisables (PROD-13 / D11).

Una solicitud **no borra datos**. Registra la intención del titular para que un
Admin la revise. Mientras está `PENDIENTE` la cuenta sigue activa y el titular
puede cancelarla. Un Admin la cierra como:

- `ATENDIDA`: la cuenta pasa a `INACTIVO` y se revocan sus sesiones; los datos
  se conservan hasta que una revisión legal defina retención o borrado.
- `RECHAZADA`: la cuenta no cambia (p. ej. retención legal vigente).

Cada transición escribe auditoría en la misma transacción.
"""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnauthenticatedError

DeletionRequestState = Literal["PENDIENTE", "CANCELADA", "ATENDIDA", "RECHAZADA"]
DeletionDecision = Literal["ATENDIDA", "RECHAZADA"]
_ALLOWED_ROLES = {"EMPRESA", "COLABORADOR"}
_TABLE = "solicitud_eliminacion_cuenta"


class DeletionRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    confirmacion: Literal["ELIMINAR"]
    motivo: str | None = Field(default=None, max_length=500)


class DeletionRequestView(BaseModel):
    id: UUID
    estado: DeletionRequestState
    motivo: str | None
    creado_en: datetime
    resuelto_en: datetime | None
    nota_resolucion: str | None


class DeletionRequestEnvelope(BaseModel):
    solicitud: DeletionRequestView | None


class DeletionRequestResolve(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: DeletionDecision
    nota: str = Field(min_length=1, max_length=500)


class AdminDeletionRequestUser(BaseModel):
    id: UUID
    nombres: str
    apellidos: str
    correo: str
    rol: Literal["EMPRESA", "COLABORADOR"]
    estado: str


class AdminDeletionRequestItem(DeletionRequestView):
    usuario: AdminDeletionRequestUser


class AdminDeletionRequestsPage(BaseModel):
    items: list[AdminDeletionRequestItem]
    total: int
    page: int
    page_size: int
    total_pages: int


_LOCK_OWNER = text(
    """
    SELECT u.usuario_id, r.codigo AS role
    FROM public.usuario u JOIN public.rol r ON r.rol_id=u.rol_id
    WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL
    FOR UPDATE OF u
    """
)
_OWNER_ROLE = text(
    """
    SELECT r.codigo FROM public.usuario u JOIN public.rol r ON r.rol_id=u.rol_id
    WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL
    """
)
_LATEST = text(
    """
    SELECT solicitud_id AS id, estado, motivo, creado_en, resuelto_en, nota_resolucion
    FROM public.solicitud_eliminacion_cuenta
    WHERE usuario_id=:user_id
    ORDER BY creado_en DESC, solicitud_id DESC
    LIMIT 1
    """
)
_PENDING = text(
    """
    SELECT solicitud_id AS id, estado, motivo, creado_en, resuelto_en, nota_resolucion
    FROM public.solicitud_eliminacion_cuenta
    WHERE usuario_id=:user_id AND estado='PENDIENTE'
    FOR UPDATE
    """
)
_INSERT = text(
    """
    INSERT INTO public.solicitud_eliminacion_cuenta (usuario_id, motivo)
    VALUES (:user_id, :motivo)
    RETURNING solicitud_id AS id, estado, motivo, creado_en, resuelto_en, nota_resolucion
    """
)
_CANCEL = text(
    """
    UPDATE public.solicitud_eliminacion_cuenta
    SET estado='CANCELADA', resuelto_en=now()
    WHERE solicitud_id=:id
    RETURNING solicitud_id AS id, estado, motivo, creado_en, resuelto_en, nota_resolucion
    """
)
_LOCK_REQUEST = text(
    """
    SELECT solicitud_id AS id, estado, motivo, creado_en, resuelto_en, nota_resolucion,
           usuario_id
    FROM public.solicitud_eliminacion_cuenta
    WHERE solicitud_id=:id
    FOR UPDATE
    """
)
_RESOLVE = text(
    """
    UPDATE public.solicitud_eliminacion_cuenta
    SET estado=:estado, resuelto_en=now(), resuelto_por=:actor, nota_resolucion=:nota
    WHERE solicitud_id=:id
    RETURNING solicitud_id AS id, estado, motivo, creado_en, resuelto_en, nota_resolucion
    """
)
_LOCK_TARGET_USER = text("SELECT estado FROM public.usuario WHERE usuario_id=:user_id FOR UPDATE")
_INACTIVATE_USER = text("UPDATE public.usuario SET estado='INACTIVO' WHERE usuario_id=:user_id")
_LOCK_COLLABORATOR_FOR_DELETION = text(
    "SELECT colaborador_id,estado,estado_disponibilidad,visible_marketplace "
    "FROM public.colaborador WHERE usuario_id=:user_id FOR UPDATE"
)
_INACTIVATE_COLLABORATOR = text(
    "UPDATE public.colaborador SET estado='INACTIVO',estado_disponibilidad='NO_DISPONIBLE',"
    "visible_marketplace=false,updated_at=clock_timestamp() WHERE colaborador_id=:id"
)
_REVOKE_SESSIONS = text(
    """
    UPDATE public.sesion_usuario
    SET revocada=true, fecha_cierre=coalesce(fecha_cierre, now())
    WHERE usuario_id=:user_id AND revocada=false AND fecha_cierre IS NULL
    """
)
_ADMIN_COUNT = text(
    """
    SELECT count(*)
    FROM public.solicitud_eliminacion_cuenta s
    JOIN public.usuario u ON u.usuario_id=s.usuario_id
    WHERE (CAST(:estado AS text) IS NULL OR s.estado=CAST(:estado AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(u.correo), lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.nombres || ' ' || u.apellidos), lower(CAST(:search AS text)))>0)
    """
)
_ADMIN_PAGE = text(
    """
    SELECT s.solicitud_id AS id, s.estado, s.motivo, s.creado_en, s.resuelto_en,
           s.nota_resolucion, u.usuario_id, u.nombres, u.apellidos, u.correo,
           r.codigo AS rol, u.estado AS usuario_estado
    FROM public.solicitud_eliminacion_cuenta s
    JOIN public.usuario u ON u.usuario_id=s.usuario_id
    JOIN public.rol r ON r.rol_id=u.rol_id
    WHERE (CAST(:estado AS text) IS NULL OR s.estado=CAST(:estado AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(u.correo), lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.nombres || ' ' || u.apellidos), lower(CAST(:search AS text)))>0)
    ORDER BY s.creado_en DESC, s.solicitud_id DESC
    LIMIT :limit OFFSET :offset
    """
)


def _view(row: object) -> DeletionRequestView:
    return DeletionRequestView.model_validate(row, from_attributes=True)


def _audit_values(view: DeletionRequestView) -> dict[str, object]:
    return {
        "estado": view.estado,
        "motivo_registrado": view.motivo is not None,
        "resuelto_en": view.resuelto_en.isoformat() if view.resuelto_en else None,
    }


async def _owner_role(session: AsyncSession, user_id: UUID, *, lock: bool) -> str:
    if lock:
        row = (await session.execute(_LOCK_OWNER, {"user_id": user_id})).mappings().one_or_none()
        role = None if row is None else str(row["role"])
    else:
        found = await session.scalar(_OWNER_ROLE, {"user_id": user_id})
        role = None if found is None else str(found)
    if role is None:
        raise UnauthenticatedError("AUTH_REQUIRED", "Inicia sesión para continuar.")
    if role not in _ALLOWED_ROLES:
        raise ForbiddenError(
            "DELETION_REQUEST_ROLE_FORBIDDEN",
            "Las cuentas administradoras no pueden solicitar su eliminación desde aquí.",
        )
    return role


async def read_own_deletion_request(
    session: AsyncSession, user_id: UUID
) -> DeletionRequestEnvelope:
    await _owner_role(session, user_id, lock=False)
    row = (await session.execute(_LATEST, {"user_id": user_id})).mappings().one_or_none()
    return DeletionRequestEnvelope(solicitud=None if row is None else _view(row))


async def create_deletion_request(
    session: AsyncSession, user_id: UUID, payload: DeletionRequestCreate
) -> tuple[DeletionRequestEnvelope, bool]:
    """Crea la solicitud o devuelve la pendiente existente (idempotente).

    El lock de la fila del usuario serializa solicitudes simultáneas; el índice
    único parcial es la segunda barrera.
    """

    await _owner_role(session, user_id, lock=True)
    existing = (await session.execute(_PENDING, {"user_id": user_id})).mappings().one_or_none()
    if existing is not None:
        return DeletionRequestEnvelope(solicitud=_view(existing)), False
    motivo = payload.motivo or None
    created = _view(
        (await session.execute(_INSERT, {"user_id": user_id, "motivo": motivo})).mappings().one()
    )
    await record_change(
        session,
        table=_TABLE,
        record_id=created.id,
        action="INSERT",
        after=_audit_values(created),
        actor_id=user_id,
    )
    return DeletionRequestEnvelope(solicitud=created), True


async def cancel_deletion_request(session: AsyncSession, user_id: UUID) -> DeletionRequestEnvelope:
    await _owner_role(session, user_id, lock=True)
    pending = (await session.execute(_PENDING, {"user_id": user_id})).mappings().one_or_none()
    if pending is None:
        raise ConflictError(
            "DELETION_REQUEST_NOT_PENDING", "No tienes una solicitud de eliminación pendiente."
        )
    before = _view(pending)
    cancelled = _view((await session.execute(_CANCEL, {"id": before.id})).mappings().one())
    await record_change(
        session,
        table=_TABLE,
        record_id=cancelled.id,
        action="UPDATE",
        before=_audit_values(before),
        after=_audit_values(cancelled),
        actor_id=user_id,
    )
    return DeletionRequestEnvelope(solicitud=cancelled)


async def list_deletion_requests(
    session: AsyncSession,
    *,
    page: int,
    page_size: int,
    state: DeletionRequestState | None,
    search: str | None,
) -> AdminDeletionRequestsPage:
    params: dict[str, object] = {"estado": state, "search": (search or "").strip() or None}
    total = int(await session.scalar(_ADMIN_COUNT, params) or 0)
    rows = (
        await session.execute(
            _ADMIN_PAGE, {**params, "limit": page_size, "offset": (page - 1) * page_size}
        )
    ).mappings()
    items = [
        AdminDeletionRequestItem(
            id=row["id"],
            estado=row["estado"],
            motivo=row["motivo"],
            creado_en=row["creado_en"],
            resuelto_en=row["resuelto_en"],
            nota_resolucion=row["nota_resolucion"],
            usuario=AdminDeletionRequestUser(
                id=row["usuario_id"],
                nombres=row["nombres"],
                apellidos=row["apellidos"],
                correo=row["correo"],
                rol=row["rol"],
                estado=row["usuario_estado"],
            ),
        )
        for row in rows
    ]
    return AdminDeletionRequestsPage(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, -(-total // page_size)),
    )


async def resolve_deletion_request(
    session: AsyncSession,
    *,
    request_id: UUID,
    payload: DeletionRequestResolve,
    actor_id: UUID,
) -> DeletionRequestView:
    row = (await session.execute(_LOCK_REQUEST, {"id": request_id})).mappings().one_or_none()
    if row is None:
        raise NotFoundError("DELETION_REQUEST_NOT_FOUND", "No encontramos la solicitud indicada.")
    before = _view(row)
    if before.estado != "PENDIENTE":
        raise ConflictError(
            "DELETION_REQUEST_NOT_PENDING", "La solicitud ya fue resuelta o cancelada."
        )
    target_id: UUID = row["usuario_id"]
    if payload.decision == "ATENDIDA":
        previous_state = str(await session.scalar(_LOCK_TARGET_USER, {"user_id": target_id}))
        if previous_state != "INACTIVO":
            await session.execute(_INACTIVATE_USER, {"user_id": target_id})
            await record_change(
                session,
                table="usuario",
                record_id=target_id,
                action="UPDATE",
                before={"estado": previous_state},
                after={"estado": "INACTIVO"},
                actor_id=actor_id,
            )
        collaborator = (
            (await session.execute(_LOCK_COLLABORATOR_FOR_DELETION, {"user_id": target_id}))
            .mappings()
            .one_or_none()
        )
        if collaborator is not None:
            before_collaborator = {
                "estado": collaborator["estado"],
                "estado_disponibilidad": collaborator["estado_disponibilidad"],
                "visible_marketplace": collaborator["visible_marketplace"],
            }
            after_collaborator = {
                "estado": "INACTIVO",
                "estado_disponibilidad": "NO_DISPONIBLE",
                "visible_marketplace": False,
            }
            if before_collaborator != after_collaborator:
                await session.execute(
                    _INACTIVATE_COLLABORATOR, {"id": collaborator["colaborador_id"]}
                )
                await record_change(
                    session,
                    table="colaborador",
                    record_id=collaborator["colaborador_id"],
                    action="UPDATE",
                    before=before_collaborator,
                    after=after_collaborator,
                    actor_id=actor_id,
                )
        await session.execute(_REVOKE_SESSIONS, {"user_id": target_id})
    resolved = _view(
        (
            await session.execute(
                _RESOLVE,
                {
                    "id": request_id,
                    "estado": payload.decision,
                    "actor": actor_id,
                    "nota": payload.nota,
                },
            )
        )
        .mappings()
        .one()
    )
    await record_change(
        session,
        table=_TABLE,
        record_id=resolved.id,
        action="UPDATE",
        before=_audit_values(before),
        after=_audit_values(resolved),
        actor_id=actor_id,
    )
    return resolved
