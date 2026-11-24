"""Lecturas acotadas y cambios de estado auditados para el portal Admin."""

from math import ceil
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.modules.admin.management_schemas import (
    AdminManagedCollaborator,
    AdminManagedCollaboratorsPage,
    AdminManagedCompaniesPage,
    AdminManagedCompany,
    AdminManagedUser,
    AdminManagedUsersPage,
    AdminManagedUserStateResponse,
)

_LIST_USERS = text(
    """
    SELECT u.usuario_id AS id,r.codigo AS role,u.nombres,u.apellidos,u.correo,u.telefono,
           u.pais,u.ciudad,u.correo_verificado,u.mfa_habilitado,u.estado,
           u.ultimo_acceso,u.created_at,
           NOT EXISTS (
               SELECT 1 FROM public.empresa e WHERE e.usuario_id=u.usuario_id
           ) AS no_company
    FROM public.usuario u
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo
    WHERE u.deleted_at IS NULL
      AND r.codigo IN ('EMPRESA','COLABORADOR')
      AND (CAST(:state AS text) IS NULL OR u.estado=CAST(:state AS text))
      AND (:without_company=false OR (
          r.codigo='EMPRESA' AND NOT EXISTS (
              SELECT 1 FROM public.empresa e WHERE e.usuario_id=u.usuario_id
          )
      ))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(u.nombres),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.nombres || ' ' || u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.correo),lower(CAST(:search AS text)))>0 OR
           strpos(lower(coalesce(u.ciudad,'')),lower(CAST(:search AS text)))>0)
    ORDER BY u.created_at DESC,u.usuario_id
    LIMIT :limit OFFSET :offset
    """
)
_COUNT_USERS = text(
    """
    SELECT count(*)
    FROM public.usuario u
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo
    WHERE u.deleted_at IS NULL
      AND r.codigo IN ('EMPRESA','COLABORADOR')
      AND (CAST(:state AS text) IS NULL OR u.estado=CAST(:state AS text))
      AND (:without_company=false OR (
          r.codigo='EMPRESA' AND NOT EXISTS (
              SELECT 1 FROM public.empresa e WHERE e.usuario_id=u.usuario_id
          )
      ))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(u.nombres),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.nombres || ' ' || u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.correo),lower(CAST(:search AS text)))>0 OR
           strpos(lower(coalesce(u.ciudad,'')),lower(CAST(:search AS text)))>0)
    """
)
_LIST_COMPANIES = text(
    """
    SELECT e.empresa_id AS id,e.usuario_id,u.nombres AS owner_nombres,
           u.apellidos AS owner_apellidos,u.correo AS owner_correo,
           u.estado AS owner_estado,u.correo_verificado AS owner_correo_verificado,
           u.mfa_habilitado AS owner_mfa_habilitado,
           a.nombre AS actividad_economica,ci.nombre AS cluster,
           es.nombre AS estructura_societaria,tc.nombre AS tipo_contribuyente,
           e.ruc,e.razon_social,coalesce(e.nombre_comercial,e.razon_social) AS nombre_comercial,
           e.correo_empresarial,e.telefono_empresarial,e.direccion,e.ciudad,e.provincia,
           e.sitio_web,e.fecha_constitucion,e.giro_negocio,
           e.tamano_empresa::text AS tamano_empresa,e.etapa_negocio::text AS etapa_negocio,
           e.numero_empleados,e.lleva_contabilidad,e.declara_impuestos,e.estado,
           coalesce(p.nombre,'Sin plan') AS plan,
           next_plan.nombre AS next_plan,
           s.cambio_plan_efectivo_en AS next_plan_effective_at,
           coalesce(s.estado,'SIN_SUSCRIPCION') AS subscription_state,
           coalesce(s.proxima_renovacion,s.fecha_fin) AS renewal,e.created_at
    FROM public.empresa e
    JOIN public.usuario u ON u.usuario_id=e.usuario_id AND u.deleted_at IS NULL
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo AND r.codigo='EMPRESA'
    LEFT JOIN public.actividad_economica a ON a.actividad_economica_id=e.actividad_economica_id
    LEFT JOIN public.cluster_industria ci ON ci.cluster_id=e.cluster_id
    LEFT JOIN public.estructura_societaria es
      ON es.estructura_societaria_id=e.estructura_societaria_id
    LEFT JOIN public.tipo_contribuyente tc ON tc.tipo_contribuyente_id=e.tipo_contribuyente_id
    LEFT JOIN LATERAL (
        SELECT sub.plan_id,sub.proximo_plan_id,sub.cambio_plan_efectivo_en,
               sub.estado,sub.proxima_renovacion,sub.fecha_fin
        FROM public.suscripcion sub
        WHERE sub.usuario_id=e.usuario_id
        ORDER BY sub.fecha_inicio DESC,sub.created_at DESC,sub.suscripcion_id DESC
        LIMIT 1
    ) s ON true
    LEFT JOIN public.plan p ON p.plan_id=s.plan_id
    LEFT JOIN public.plan next_plan ON next_plan.plan_id=s.proximo_plan_id
    WHERE (CAST(:state AS text) IS NULL OR e.estado=CAST(:state AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(
               lower(coalesce(e.nombre_comercial,e.razon_social)),
               lower(CAST(:search AS text))
           )>0 OR
           strpos(lower(e.razon_social),lower(CAST(:search AS text)))>0 OR
           strpos(lower(e.ruc),lower(CAST(:search AS text)))>0 OR
           strpos(lower(coalesce(e.correo_empresarial,'')),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.nombres || ' ' || u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.correo),lower(CAST(:search AS text)))>0)
    ORDER BY e.created_at DESC,e.empresa_id
    LIMIT :limit OFFSET :offset
    """
)
_COUNT_COMPANIES = text(
    """
    SELECT count(*)
    FROM public.empresa e
    JOIN public.usuario u ON u.usuario_id=e.usuario_id AND u.deleted_at IS NULL
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo AND r.codigo='EMPRESA'
    WHERE (CAST(:state AS text) IS NULL OR e.estado=CAST(:state AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(
               lower(coalesce(e.nombre_comercial,e.razon_social)),
               lower(CAST(:search AS text))
           )>0 OR
           strpos(lower(e.razon_social),lower(CAST(:search AS text)))>0 OR
           strpos(lower(e.ruc),lower(CAST(:search AS text)))>0 OR
           strpos(lower(coalesce(e.correo_empresarial,'')),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.nombres || ' ' || u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.correo),lower(CAST(:search AS text)))>0)
    """
)
_LIST_COLLABORATORS = text(
    """
    SELECT c.colaborador_id AS id,c.usuario_id,u.nombres,u.apellidos,u.correo,
           u.estado AS account_state,u.correo_verificado AS account_email_verified,
           u.mfa_habilitado AS account_mfa_enabled,
           c.area_especializacion,c.profesion,c.trabajo_actual,
           c.modalidad_atencion::text AS modalidad_atencion,c.pais_atencion,c.ciudad_atencion,
           c.anios_experiencia,c.cv_visible,c.estado_disponibilidad,c.visible_marketplace,
           c.estado,c.approved_at,c.created_at,
           (SELECT count(*)::integer
            FROM public.cita appointment
            WHERE appointment.colaborador_id=c.colaborador_id
              AND appointment.estado IN ('PROGRAMADA','CONFIRMADA')
              AND appointment.fecha_fin>clock_timestamp()) AS active_appointments,
           coalesce(ARRAY(
               SELECT ep.nombre
               FROM public.colaborador_especialidad ce
               JOIN public.especialidad_profesional ep
                 ON ep.especialidad_id=ce.especialidad_id
               WHERE ce.colaborador_id=c.colaborador_id AND ce.activo
               ORDER BY ce.es_principal DESC,ep.nombre
           ),ARRAY[]::text[]) AS specialties
    FROM public.colaborador c
    JOIN public.usuario u ON u.usuario_id=c.usuario_id AND u.deleted_at IS NULL
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo AND r.codigo='COLABORADOR'
    WHERE (CAST(:account_state AS text) IS NULL OR u.estado=CAST(:account_state AS text))
      AND (CAST(:profile_state AS text) IS NULL OR c.estado=CAST(:profile_state AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(u.nombres || ' ' || u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.correo),lower(CAST(:search AS text)))>0 OR
           strpos(lower(c.profesion),lower(CAST(:search AS text)))>0 OR
           strpos(lower(c.area_especializacion),lower(CAST(:search AS text)))>0)
    ORDER BY c.created_at DESC,c.colaborador_id
    LIMIT :limit OFFSET :offset
    """
)
_COUNT_COLLABORATORS = text(
    """
    SELECT count(*)
    FROM public.colaborador c
    JOIN public.usuario u ON u.usuario_id=c.usuario_id AND u.deleted_at IS NULL
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo AND r.codigo='COLABORADOR'
    WHERE (CAST(:account_state AS text) IS NULL OR u.estado=CAST(:account_state AS text))
      AND (CAST(:profile_state AS text) IS NULL OR c.estado=CAST(:profile_state AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(u.nombres || ' ' || u.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(u.correo),lower(CAST(:search AS text)))>0 OR
           strpos(lower(c.profesion),lower(CAST(:search AS text)))>0 OR
           strpos(lower(c.area_especializacion),lower(CAST(:search AS text)))>0)
    """
)
_LOCK_MANAGED_USER = text(
    """
    SELECT u.usuario_id,u.estado,r.codigo AS role
    FROM public.usuario u
    JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo
    WHERE u.usuario_id=:user_id AND u.deleted_at IS NULL
    FOR UPDATE OF u
    """
)
_UPDATE_USER_STATE = text(
    """
    UPDATE public.usuario SET estado=:state,updated_at=now()
    WHERE usuario_id=:user_id AND deleted_at IS NULL
    RETURNING usuario_id,estado
    """
)
_REVOKE_MANAGED_USER_SESSIONS = text(
    """
    UPDATE public.sesion_usuario
    SET revocada=true,fecha_cierre=coalesce(fecha_cierre,now())
    WHERE usuario_id=:user_id AND revocada=false AND fecha_cierre IS NULL
    """
)


def _page(total: int, page: int, page_size: int) -> dict[str, int]:
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": ceil(total / page_size) if total else 0,
    }


def _query_values(*, page: int, page_size: int, search: str | None) -> dict[str, object]:
    cleaned_search = search.strip() if search and search.strip() else None
    return {
        "search": cleaned_search,
        "limit": page_size,
        "offset": (page - 1) * page_size,
    }


async def list_managed_users(
    session: AsyncSession,
    *,
    page: int,
    page_size: int,
    search: str | None,
    state: str | None,
    without_company: bool,
) -> AdminManagedUsersPage:
    values = _query_values(page=page, page_size=page_size, search=search)
    params = values | {"state": state, "without_company": without_company}
    total = int((await session.scalar(_COUNT_USERS, params)) or 0)
    rows = (await session.execute(_LIST_USERS, params)).mappings().all()
    return AdminManagedUsersPage(
        **_page(total, page, page_size),
        items=[AdminManagedUser.model_validate(row) for row in rows],
    )


async def list_managed_companies(
    session: AsyncSession,
    *,
    page: int,
    page_size: int,
    search: str | None,
    state: str | None,
) -> AdminManagedCompaniesPage:
    values = _query_values(page=page, page_size=page_size, search=search)
    params = values | {"state": state}
    total = int((await session.scalar(_COUNT_COMPANIES, params)) or 0)
    rows = (await session.execute(_LIST_COMPANIES, params)).mappings().all()
    return AdminManagedCompaniesPage(
        **_page(total, page, page_size),
        items=[AdminManagedCompany.model_validate(row) for row in rows],
    )


async def list_managed_collaborators(
    session: AsyncSession,
    *,
    page: int,
    page_size: int,
    search: str | None,
    account_state: str | None,
    profile_state: str | None,
) -> AdminManagedCollaboratorsPage:
    values = _query_values(page=page, page_size=page_size, search=search)
    params = values | {"account_state": account_state, "profile_state": profile_state}
    total = int((await session.scalar(_COUNT_COLLABORATORS, params)) or 0)
    rows = (await session.execute(_LIST_COLLABORATORS, params)).mappings().all()
    return AdminManagedCollaboratorsPage(
        **_page(total, page, page_size),
        items=[AdminManagedCollaborator.model_validate(row) for row in rows],
    )


async def update_managed_user_state(
    session: AsyncSession,
    *,
    user_id: UUID,
    next_state: Literal["ACTIVO", "SUSPENDIDO"],
    actor_id: UUID,
) -> AdminManagedUserStateResponse:
    row = (await session.execute(_LOCK_MANAGED_USER, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise NotFoundError("ADMIN_USER_NOT_FOUND", "No encontramos la cuenta solicitada.")
    if row["role"] == "ADMIN":
        raise ForbiddenError(
            "ADMIN_ACCOUNT_STATE_FORBIDDEN",
            "El estado de las cuentas administradoras no se puede cambiar desde esta pantalla.",
        )
    previous_state = str(row["estado"])
    if previous_state not in {"ACTIVO", "SUSPENDIDO"}:
        raise ConflictError(
            "ADMIN_USER_STATE_NOT_CHANGEABLE",
            "Esta cuenta tiene un estado que no se puede cambiar desde esta pantalla.",
        )
    if previous_state == next_state:
        raise ConflictError(
            "ADMIN_USER_STATE_UNCHANGED", "La cuenta ya se encuentra en el estado solicitado."
        )

    result = (
        (await session.execute(_UPDATE_USER_STATE, {"user_id": user_id, "state": next_state}))
        .mappings()
        .one()
    )
    if next_state == "SUSPENDIDO":
        await session.execute(_REVOKE_MANAGED_USER_SESSIONS, {"user_id": user_id})
    await record_change(
        session,
        table="usuario",
        record_id=user_id,
        action="UPDATE",
        before={"estado": previous_state},
        after={"estado": next_state},
        actor_id=actor_id,
    )
    return AdminManagedUserStateResponse.model_validate(
        {"id": result["usuario_id"], "estado": result["estado"]}
    )
