"""Bounded, entitlement-aware search over approved public collaborator profiles."""

import math
import unicodedata
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError
from app.modules.billing.entitlements import get_entitlements
from app.modules.marketplace.schemas import (
    MarketplaceProfessional,
    MarketplaceSearchResponse,
    MarketplaceSpecialty,
)

MarketplaceSort = Literal[
    "RELEVANCIA",
    "MEJOR_CALIFICADOS",
    "MAS_RESENAS",
    "MENOR_PRECIO",
    "MAYOR_EXPERIENCIA",
]
MarketplaceModality = Literal["VIRTUAL", "PRESENCIAL", "AMBAS"]

DEFAULT_PAGE_SIZE = 6
MAX_PAGE_SIZE = 24
MAX_SEARCH_LENGTH = 100
MAX_SPECIALTIES = 100
MAX_FEATURED = 10

_RATE_SQL = (
    "COALESCE(c.tarifa_referencial, "
    "(SELECT min(service.tarifa_referencial) FROM public.servicio_profesional service "
    "WHERE service.colaborador_id=c.colaborador_id AND service.activo))"
)

_EXPERIENCE_SQL = """COALESCE(
    c.anios_experiencia,
    (SELECT relation.anios_experiencia
     FROM public.colaborador_especialidad relation
     JOIN public.especialidad_profesional specialty
       ON specialty.especialidad_id=relation.especialidad_id AND specialty.activo
     WHERE relation.colaborador_id=c.colaborador_id
       AND relation.activo AND relation.es_principal
     ORDER BY specialty.codigo LIMIT 1),
    0
)"""

_SELECT_PROFESSIONAL = """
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

_FROM_PUBLIC_PROFILES = """
FROM public.colaborador c
JOIN public.usuario account
 ON account.usuario_id=c.usuario_id
 AND account.estado='ACTIVO'
 AND account.correo_verificado
 AND account.deleted_at IS NULL
JOIN public.rol role
  ON role.rol_id=account.rol_id
 AND role.activo
 AND role.codigo='COLABORADOR'
JOIN public.postulacion_profesional application
  ON application.postulacion_id=c.postulacion_id
 AND application.estado='APROBADA'
LEFT JOIN public.vw_calificacion_colaborador rating
  ON rating.colaborador_id=c.colaborador_id
WHERE c.estado='ACTIVO'
  AND c.visible_marketplace
  AND c.estado_disponibilidad='DISPONIBLE'
  AND COALESCE(c.tarifa_referencial,
      (SELECT min(service.tarifa_referencial)
       FROM public.servicio_profesional service
       WHERE service.colaborador_id=c.colaborador_id AND service.activo)) IS NOT NULL
"""

_SEARCHABLE_NAME = (
    "translate(lower(concat_ws(' ', account.nombres, account.apellidos)), 'áéíóúüñ', 'aeiouun')"
)
_RATING = "COALESCE(rating.calificacion_promedio,0)"
_REVIEW_COUNT = "COALESCE(rating.cantidad_resenas,0)"

_ORDER_BY: dict[MarketplaceSort, str] = {
    "RELEVANCIA": (
        f"CASE WHEN :query='' THEN 0 WHEN {_SEARCHABLE_NAME}=:query THEN 0 "
        f"WHEN strpos({_SEARCHABLE_NAME},:query)>0 THEN 1 ELSE 2 END, "
        f"{_RATING} DESC, {_REVIEW_COUNT} DESC, "
        "lower(account.nombres),lower(account.apellidos),c.colaborador_id"
    ),
    "MEJOR_CALIFICADOS": (
        f"{_RATING} DESC,{_REVIEW_COUNT} DESC,"
        "lower(account.nombres),lower(account.apellidos),c.colaborador_id"
    ),
    "MAS_RESENAS": (
        f"{_REVIEW_COUNT} DESC,{_RATING} DESC,"
        "lower(account.nombres),lower(account.apellidos),c.colaborador_id"
    ),
    "MENOR_PRECIO": (
        f"{_RATE_SQL} ASC,{_RATING} DESC,"
        "lower(account.nombres),lower(account.apellidos),c.colaborador_id"
    ),
    "MAYOR_EXPERIENCIA": (
        f"{_EXPERIENCE_SQL} DESC,{_RATING} DESC,"
        "lower(account.nombres),lower(account.apellidos),c.colaborador_id"
    ),
}


def normalize_search_query(value: str | None) -> str:
    if value is None:
        return ""
    decomposed = unicodedata.normalize("NFKD", value.casefold())
    without_marks = "".join(
        character for character in decomposed if not unicodedata.combining(character)
    )
    return " ".join(without_marks.split())[:MAX_SEARCH_LENGTH]


async def _require_marketplace_access(session: AsyncSession, user_id: UUID) -> None:
    role = await session.scalar(
        text(
            "SELECT role.codigo FROM public.usuario account "
            "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
            "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
            "AND account.deleted_at IS NULL"
        ),
        {"user_id": user_id},
    )
    if role != "EMPRESA":
        raise ForbiddenError("MARKETPLACE_FORBIDDEN", "El marketplace es para cuentas Empresa.")

    entitlements = await get_entitlements(session, user_id)
    modules = entitlements["modules"]
    if entitlements["has_entitlements"] is not True or not isinstance(modules, list):
        raise ForbiddenError(
            "MARKETPLACE_MODULE_FORBIDDEN", "Tu plan no incluye acceso al marketplace."
        )
    if "MARKETPLACE" not in modules:
        raise ForbiddenError(
            "MARKETPLACE_MODULE_FORBIDDEN", "Tu plan no incluye acceso al marketplace."
        )


def _filters(
    *,
    query: str,
    specialty_id: UUID | None,
    modality: MarketplaceModality | None,
    minimum_rating: Decimal | None,
    maximum_rate: Decimal | None,
) -> tuple[list[str], dict[str, object]]:
    conditions: list[str] = []
    params: dict[str, object] = {"query": query}
    if query:
        conditions.append(
            "(strpos(translate(lower(concat_ws(' ', account.nombres, account.apellidos, "
            "c.area_especializacion, c.profesion, c.trabajo_actual, "
            "c.descripcion_profesional, c.ciudad_atencion, application.ciudad)), "
            "'áéíóúüñ', 'aeiouun'),:query)>0 OR EXISTS ("
            "SELECT 1 FROM public.colaborador_especialidad relation "
            "JOIN public.especialidad_profesional specialty "
            "ON specialty.especialidad_id=relation.especialidad_id AND specialty.activo "
            "WHERE relation.colaborador_id=c.colaborador_id AND relation.activo AND "
            "strpos(translate(lower(concat_ws(' ',specialty.codigo,specialty.nombre,"
            "specialty.categoria)),'áéíóúüñ','aeiouun'),:query)>0))"
        )
    if specialty_id is not None:
        conditions.append(
            "EXISTS (SELECT 1 FROM public.colaborador_especialidad relation "
            "JOIN public.especialidad_profesional specialty "
            "ON specialty.especialidad_id=relation.especialidad_id AND specialty.activo "
            "WHERE relation.colaborador_id=c.colaborador_id AND relation.activo "
            "AND specialty.especialidad_id=:specialty_id)"
        )
        params["specialty_id"] = specialty_id
    if modality is not None:
        if modality == "AMBAS":
            conditions.append("c.modalidad_atencion::text='AMBAS'")
        else:
            conditions.append("c.modalidad_atencion::text IN (:modality,'AMBAS')")
            params["modality"] = modality
    if minimum_rating is not None:
        conditions.append(f"{_RATING}>=:minimum_rating")
        params["minimum_rating"] = minimum_rating
    if maximum_rate is not None:
        conditions.append(f"{_RATE_SQL}<=:maximum_rate")
        params["maximum_rate"] = maximum_rate
    return conditions, params


def _public_professional(fields: RowMapping) -> MarketplaceProfessional:
    return MarketplaceProfessional.model_validate(
        {
            "id": fields["id"],
            "nombres": fields["nombres"],
            "apellidos": fields["apellidos"],
            "area_especializacion": fields["area_especializacion"],
            "profesion": fields["profesion"],
            "trabajo_actual": fields["trabajo_actual"],
            "descripcion_profesional": fields["descripcion_profesional"],
            "modalidad_atencion": fields["modalidad_atencion"],
            "pais_atencion": fields["pais_atencion"],
            "ciudad_atencion": fields["ciudad_atencion"],
            "zona_horaria": fields["zona_horaria"],
            "tarifa_referencial": fields["tarifa_referencial"],
            "anios_experiencia": fields["anios_experiencia"],
            "cv_visible": fields["cv_visible"],
            "estado_disponibilidad": fields["estado_disponibilidad"],
            "visible_marketplace": fields["visible_marketplace"],
            "estado": fields["estado"],
            "especialidad_ids": fields["especialidad_ids"],
            "especialidad_principal_id": fields["especialidad_principal_id"],
            "calificacion_promedio": fields["calificacion_promedio"],
            "cantidad_resenas": fields["cantidad_resenas"],
            "tiene_servicios_activos": fields["tiene_servicios_activos"],
        }
    )


async def _professionals(
    session: AsyncSession,
    *,
    conditions: list[str],
    params: dict[str, object],
    order_by: str,
    limit: int,
    offset: int = 0,
) -> list[MarketplaceProfessional]:
    where = " AND " + " AND ".join(conditions) if conditions else ""
    result = await session.execute(
        text(
            _SELECT_PROFESSIONAL
            + _FROM_PUBLIC_PROFILES
            + where
            + f" ORDER BY {order_by} LIMIT :limit OFFSET :offset"
        ),
        {**params, "limit": limit, "offset": offset},
    )
    return [_public_professional(row) for row in result.mappings().all()]


async def _specialties(session: AsyncSession) -> list[MarketplaceSpecialty]:
    result = await session.execute(
        text(
            "SELECT especialidad_id AS id,codigo,nombre,categoria "
            "FROM public.especialidad_profesional WHERE activo "
            "ORDER BY categoria NULLS LAST,nombre,codigo LIMIT :limit"
        ),
        {"limit": MAX_SPECIALTIES},
    )
    return [MarketplaceSpecialty.model_validate(row) for row in result.mappings().all()]


async def search_marketplace_professionals(
    session: AsyncSession,
    user_id: UUID,
    *,
    query: str | None,
    specialty_id: UUID | None,
    modality: MarketplaceModality | None,
    minimum_rating: Decimal | None,
    maximum_rate: Decimal | None,
    sort: MarketplaceSort,
    page: int,
    page_size: int,
) -> MarketplaceSearchResponse:
    await _require_marketplace_access(session, user_id)
    normalized_query = normalize_search_query(query)
    conditions, params = _filters(
        query=normalized_query,
        specialty_id=specialty_id,
        modality=modality,
        minimum_rating=minimum_rating,
        maximum_rate=maximum_rate,
    )
    where = " AND " + " AND ".join(conditions) if conditions else ""
    total = int(
        await session.scalar(
            text("SELECT count(*) " + _FROM_PUBLIC_PROFILES + where),
            params,
        )
        or 0
    )
    total_pages = math.ceil(total / page_size) if total else 0
    current_page = min(page, total_pages) if total_pages else 0
    items = (
        await _professionals(
            session,
            conditions=conditions,
            params=params,
            order_by=_ORDER_BY[sort],
            limit=page_size,
            offset=(current_page - 1) * page_size,
        )
        if current_page
        else []
    )
    featured = await _professionals(
        session,
        conditions=[],
        params={"query": ""},
        order_by=_ORDER_BY["MEJOR_CALIFICADOS"],
        limit=MAX_FEATURED,
    )
    return MarketplaceSearchResponse(
        items=items,
        featured=featured,
        especialidades=await _specialties(session),
        total=total,
        page=current_page,
        page_size=page_size,
        total_pages=total_pages,
    )
