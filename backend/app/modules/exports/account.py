"""Exportación propia de los datos de la cuenta (PROD-13, RF-04/RNF-14).

Reúne, para el titular de la sesión, los datos personales y de perfil que SAFE
guarda sobre su cuenta. Nunca incluye hashes, secretos MFA, tokens de sesión ni
rutas internas de archivos privados. Los datos financieros por empresa siguen
en la exportación por empresa (`/companies/{id}/exports/{kind}`).
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal
from ipaddress import IPv4Address, IPv6Address
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, UnauthenticatedError
from app.modules.exports.service import encode_export_payload

EXPORT_FORMAT = "safe-account-export/v1"
MAX_ROWS_PER_SECTION = 500
_ALLOWED_ROLES = {"EMPRESA", "COLABORADOR"}

_ACCOUNT = text(
    """
    SELECT u.usuario_id AS id, r.codigo AS rol, u.nombres, u.apellidos, u.correo,
           u.correo_verificado, u.telefono, u.pais, u.ciudad, u.mfa_habilitado,
           u.estado, u.ultimo_acceso, u.created_at, u.updated_at
    FROM public.usuario u JOIN public.rol r ON r.rol_id=u.rol_id
    WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL
    """
)
_PREFERENCES = text(
    """
    SELECT notificaciones_internas, notificaciones_correo, recordatorios_tributarios,
           notificaciones_contacto, notificaciones_suscripcion,
           frecuencia_resumen::text AS frecuencia_resumen, modo_guiado, updated_at
    FROM public.preferencia_usuario WHERE usuario_id=:user_id
    """
)
_LEGAL = text(
    """
    SELECT d.tipo, d.titulo, d.version, a.aceptado_at,
           host(a.direccion_ip) AS direccion_ip, a.user_agent
    FROM public.aceptacion_legal a
    JOIN public.documento_legal d ON d.documento_legal_id=a.documento_legal_id
    WHERE a.usuario_id=:user_id
    ORDER BY a.aceptado_at DESC LIMIT :limit
    """
)
_COMPANIES = text(
    """
    SELECT e.empresa_id AS id, e.ruc, e.razon_social, e.nombre_comercial,
           e.correo_empresarial, e.telefono_empresarial, e.direccion, e.ciudad,
           e.provincia, e.sitio_web, e.fecha_constitucion, e.giro_negocio,
           e.tamano_empresa::text AS tamano_empresa, e.etapa_negocio::text AS etapa_negocio,
           e.numero_empleados, e.lleva_contabilidad, e.declara_impuestos,
           e.agente_retencion, e.objetivo_principal, e.meta_financiera, e.estado,
           e.created_at, e.updated_at, rl.nombre AS representante_nombre,
           rl.cedula AS representante_cedula
    FROM public.empresa e
    LEFT JOIN public.empresa_representante_legal rl ON rl.empresa_id=e.empresa_id
    WHERE e.usuario_id=:user_id
    ORDER BY e.created_at, e.empresa_id LIMIT :limit
    """
)
_COLLABORATOR = text(
    """
    SELECT colaborador_id AS id, area_especializacion, profesion, trabajo_actual,
           numero_licencia, entidad_emisora, descripcion_profesional,
           modalidad_atencion::text AS modalidad_atencion, pais_atencion, ciudad_atencion,
           zona_horaria, tarifa_referencial, anios_experiencia, cv_visible,
           estado_disponibilidad, visible_marketplace, estado, approved_at,
           created_at, updated_at,
           cv_url IS NOT NULL AS tiene_cv,
           archivo_credencial_url IS NOT NULL AS tiene_credencial,
           foto_perfil_url IS NOT NULL AS tiene_foto
    FROM public.colaborador WHERE usuario_id=:user_id
    """
)
_SERVICES = text(
    """
    SELECT servicio_id AS id, nombre, descripcion, duracion_estimada_minutos,
           tarifa_referencial, moneda, modalidad::text AS modalidad, activo,
           created_at, updated_at
    FROM public.servicio_profesional WHERE colaborador_id=:collaborator_id
    ORDER BY created_at, servicio_id LIMIT :limit
    """
)
_SPECIALTIES = text(
    """
    SELECT e.codigo, e.nombre, ce.es_principal, ce.anios_experiencia, ce.activo
    FROM public.colaborador_especialidad ce
    JOIN public.especialidad_profesional e ON e.especialidad_id=ce.especialidad_id
    WHERE ce.colaborador_id=:collaborator_id
    ORDER BY ce.es_principal DESC, e.codigo LIMIT :limit
    """
)
_COLLABORATOR_PREFERENCES = text(
    """
    SELECT categoria, correo_activo, frecuencia, updated_at
    FROM public.preferencia_notificacion_colaborador WHERE colaborador_id=:collaborator_id
    ORDER BY categoria LIMIT :limit
    """
)
_DELETION_REQUESTS = text(
    """
    SELECT solicitud_id AS id, estado, motivo, creado_en, resuelto_en, nota_resolucion
    FROM public.solicitud_eliminacion_cuenta WHERE usuario_id=:user_id
    ORDER BY creado_en DESC LIMIT :limit
    """
)
_SESSIONS = text(
    """
    SELECT fecha_inicio, fecha_expiracion, fecha_cierre, revocada, recordarme,
           host(direccion_ip) AS direccion_ip, user_agent
    FROM public.sesion_usuario WHERE usuario_id=:user_id
    ORDER BY fecha_inicio DESC LIMIT :limit
    """
)


def _plain(value: Any) -> Any:
    if isinstance(value, UUID | Decimal | IPv4Address | IPv6Address):
        return str(value)
    if isinstance(value, datetime | date):
        return value.isoformat()
    return value


def _row(row: RowMapping) -> dict[str, Any]:
    return {key: _plain(value) for key, value in row.items()}


async def _rows(session: AsyncSession, query: Any, **params: Any) -> list[dict[str, Any]]:
    result = await session.execute(query, {**params, "limit": MAX_ROWS_PER_SECTION})
    return [_row(row) for row in result.mappings()]


async def build_account_export(session: AsyncSession, user_id: UUID) -> bytes:
    account_row = (await session.execute(_ACCOUNT, {"user_id": user_id})).mappings().one_or_none()
    if account_row is None:
        raise UnauthenticatedError("AUTH_REQUIRED", "Inicia sesión para continuar.")
    account = _row(account_row)
    if account["rol"] not in _ALLOWED_ROLES:
        raise ForbiddenError(
            "ACCOUNT_EXPORT_ROLE_FORBIDDEN",
            "Las cuentas administradoras no tienen una exportación de datos personales aquí.",
        )

    preferences = (
        (await session.execute(_PREFERENCES, {"user_id": user_id})).mappings().one_or_none()
    )
    companies = []
    for company in await _rows(session, _COMPANIES, user_id=user_id):
        name = company.pop("representante_nombre")
        cedula = company.pop("representante_cedula")
        company["representante_legal"] = (
            None if name is None else {"nombre": name, "cedula": cedula}
        )
        companies.append(company)

    collaborator: dict[str, Any] | None = None
    collaborator_row = (
        (await session.execute(_COLLABORATOR, {"user_id": user_id})).mappings().one_or_none()
    )
    if collaborator_row is not None:
        collaborator = _row(collaborator_row)
        collaborator_id = collaborator_row["id"]
        collaborator["servicios"] = await _rows(session, _SERVICES, collaborator_id=collaborator_id)
        collaborator["especialidades"] = await _rows(
            session, _SPECIALTIES, collaborator_id=collaborator_id
        )
        collaborator["preferencias_notificacion"] = await _rows(
            session, _COLLABORATOR_PREFERENCES, collaborator_id=collaborator_id
        )

    payload: dict[str, object] = {
        "formato": EXPORT_FORMAT,
        "generado_en": datetime.now(UTC).isoformat(),
        "nota": (
            "Datos personales y de perfil de tu cuenta. Los registros financieros, "
            "diagnósticos y simulaciones se exportan por empresa."
        ),
        "cuenta": account,
        "preferencias": None if preferences is None else _row(preferences),
        "aceptaciones_legales": await _rows(session, _LEGAL, user_id=user_id),
        "empresas": companies,
        "colaborador": collaborator,
        "solicitudes_eliminacion": await _rows(session, _DELETION_REQUESTS, user_id=user_id),
        "sesiones": await _rows(session, _SESSIONS, user_id=user_id),
    }
    return encode_export_payload(payload)
