"""ADMIN application projections and lookup of scoped private attachments."""

from dataclasses import dataclass
from math import ceil
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ServiceUnavailableError
from app.modules.admin.application_schemas import (
    AdminApplicationAttachment,
    AdminApplicationDetail,
    AdminApplicationListItem,
    AdminApplicationsPage,
    ApplicationFileKind,
    ApplicationListOrder,
    ApplicationState,
)

_LIST_APPLICATIONS = text(
    """
    SELECT p.postulacion_id AS id,p.nombres,p.apellidos,p.correo,p.area_especializacion,
           p.estado,p.created_at,p.reviewed_at,
           (NULLIF(p.cv_url,'') IS NOT NULL OR EXISTS (
               SELECT 1 FROM public.postulacion_archivo f
               WHERE f.postulacion_id=p.postulacion_id AND f.tipo='CV'
           )) AS tiene_cv,
           (NULLIF(p.archivo_credencial_url,'') IS NOT NULL OR EXISTS (
               SELECT 1 FROM public.postulacion_archivo f
               WHERE f.postulacion_id=p.postulacion_id AND f.tipo='CREDENCIAL'
           )) AS tiene_credencial
    FROM public.postulacion_profesional p
    WHERE (CAST(:state AS text) IS NULL OR p.estado=CAST(:state AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(p.nombres || ' ' || p.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(p.correo),lower(CAST(:search AS text)))>0 OR
           strpos(lower(p.area_especializacion),lower(CAST(:search AS text)))>0)
    ORDER BY CASE WHEN :order='prioridad' AND p.estado IN ('PENDIENTE','EN_REVISION') THEN 0
                  WHEN :order='prioridad' THEN 1 ELSE 0 END,
             CASE WHEN :order='recientes' THEN p.created_at END DESC,
             CASE WHEN :order='prioridad' THEN p.created_at END ASC,
             p.postulacion_id
    LIMIT :limit OFFSET :offset
    """
)
_COUNT_APPLICATIONS = text(
    """
    SELECT count(*) FROM public.postulacion_profesional p
    WHERE (CAST(:state AS text) IS NULL OR p.estado=CAST(:state AS text))
      AND (CAST(:search AS text) IS NULL OR
           strpos(lower(p.nombres || ' ' || p.apellidos),lower(CAST(:search AS text)))>0 OR
           strpos(lower(p.correo),lower(CAST(:search AS text)))>0 OR
           strpos(lower(p.area_especializacion),lower(CAST(:search AS text)))>0)
    """
)
_DETAIL_APPLICATION = text(
    """
    SELECT p.postulacion_id AS id,p.nombres,p.apellidos,p.correo,p.telefono,p.pais,p.ciudad,
           p.area_especializacion,p.especialidad_principal,p.trabajo_actual,p.numero_licencia,
           p.entidad_emisora,p.como_llego_safe,p.codigo_invitacion,p.descripcion_profesional,
           p.modalidad_atencion::text AS modalidad_atencion,p.tarifa_referencial,
           p.dias_disponibles,p.hora_inicio_referencial,p.hora_fin_referencial,p.estado,
           p.created_at,p.reviewed_at,p.motivo_rechazo,p.acepta_terminos,p.acepta_validacion,
           review.usuario_id AS reviewed_by,
           review.valores_nuevos->>'evidencia_revision' AS evidencia_revision,
           (p.estado='APROBADA' AND EXISTS (
               SELECT 1 FROM public.usuario u
               JOIN public.rol r USING(rol_id)
               JOIN public.colaborador c USING(usuario_id)
               WHERE lower(u.correo)=lower(p.correo)
                 AND c.postulacion_id=p.postulacion_id
                 AND r.codigo='COLABORADOR' AND r.activo
                 AND u.estado='INACTIVO' AND u.correo_verificado=false
                 AND u.deleted_at IS NULL AND c.estado='INACTIVO'
           )) AS activation_pending
    FROM public.postulacion_profesional p
    LEFT JOIN LATERAL (
        SELECT a.usuario_id,a.valores_nuevos
        FROM public.auditoria_cambio a
        WHERE a.tabla_afectada='postulacion_profesional'
          AND a.registro_id=p.postulacion_id AND a.accion='UPDATE'
        ORDER BY a.created_at DESC,a.auditoria_cambio_id DESC LIMIT 1
    ) review ON true
    WHERE p.postulacion_id=:id
    """
)
_APPLICATION_FILES = text(
    """
    SELECT tipo,nombre_original,content_type,size_bytes,scan_status,storage_key
    FROM public.postulacion_archivo
    WHERE postulacion_id=:id
    ORDER BY CASE tipo WHEN 'CV' THEN 0 WHEN 'CREDENCIAL' THEN 1 ELSE 2 END,tipo
    """
)
_APPLICATION_FILE = text(
    """
    SELECT tipo,nombre_original,content_type,size_bytes,scan_status,storage_key
    FROM public.postulacion_archivo
    WHERE postulacion_id=:id AND tipo=:kind
    """
)
_FILE_LIMITS = {"CV": 10 * 1024 * 1024, "CREDENCIAL": 10 * 1024 * 1024, "FOTO": 5 * 1024 * 1024}
_FILE_MIME_TYPES = {
    "CV": {"application/pdf"},
    "CREDENCIAL": {"application/pdf", "image/jpeg", "image/png"},
    "FOTO": {"image/jpeg", "image/png"},
}


@dataclass(frozen=True, slots=True)
class AdminApplicationFile:
    tipo: ApplicationFileKind
    nombre: str
    content_type: str
    size_bytes: int
    scan_status: str
    storage_key: str


@dataclass(frozen=True, slots=True)
class AdminApplicationDownload:
    nombre: str
    content_type: str
    size_bytes: int
    storage_key: str


async def list_admin_applications(
    session: AsyncSession,
    *,
    page: int,
    page_size: int,
    search: str | None,
    state: ApplicationState | None,
    order: ApplicationListOrder = "prioridad",
) -> AdminApplicationsPage:
    normalized_search = search.strip() if search and search.strip() else None
    params = {"search": normalized_search, "state": state, "order": order}
    total = int((await session.scalar(_COUNT_APPLICATIONS, params)) or 0)
    result = await session.execute(
        _LIST_APPLICATIONS,
        {**params, "limit": page_size, "offset": (page - 1) * page_size},
    )
    return AdminApplicationsPage(
        items=[AdminApplicationListItem.model_validate(dict(row)) for row in result.mappings()],
        page=page,
        page_size=page_size,
        total=total,
        total_pages=max(1, ceil(total / page_size)),
    )


async def get_admin_application(
    session: AsyncSession, application_id: UUID
) -> AdminApplicationDetail:
    result = await session.execute(_DETAIL_APPLICATION, {"id": application_id})
    application = result.mappings().one_or_none()
    if application is None:
        raise NotFoundError("PROFESSIONAL_APPLICATION_NOT_FOUND", "No encontramos la postulación.")
    files = await session.execute(_APPLICATION_FILES, {"id": application_id})
    attachments = [
        AdminApplicationAttachment(
            tipo=row["tipo"],
            nombre=row["nombre_original"],
            content_type=row["content_type"],
            size_bytes=row["size_bytes"],
            scan_status=row["scan_status"],
            descarga=f"/api/v1/admin/applications/{application_id}/files/{row['tipo']}",
        )
        for row in files.mappings()
    ]
    return AdminApplicationDetail.model_validate({**dict(application), "archivos": attachments})


async def get_admin_application_file(
    session: AsyncSession,
    application_id: UUID,
    kind: ApplicationFileKind,
) -> AdminApplicationDownload:
    row = (
        (await session.execute(_APPLICATION_FILE, {"id": application_id, "kind": kind}))
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "PROFESSIONAL_APPLICATION_FILE_NOT_FOUND", "No encontramos el archivo solicitado."
        )
    if (
        row["content_type"] not in _FILE_MIME_TYPES[kind]
        or not 0 < row["size_bytes"] <= _FILE_LIMITS[kind]
    ):
        raise ServiceUnavailableError(
            "PROFESSIONAL_APPLICATION_FILE_UNAVAILABLE",
            "El archivo no está disponible para descarga segura.",
        )
    return AdminApplicationDownload(
        nombre=row["nombre_original"],
        content_type=row["content_type"],
        size_bytes=row["size_bytes"],
        storage_key=row["storage_key"],
    )
