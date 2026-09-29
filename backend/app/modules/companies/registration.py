"""Caso de uso atómico para registrar una empresa desde el asistente."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change, record_system_log
from app.core.errors import ConflictError, ForbiddenError, UnprocessableError
from app.modules.companies.schemas import (
    CompanyRecordResponse,
    CompanyRegistrationRequest,
    CompanyRegistrationResponse,
)

_INSERT_COMPANY = text(
    """
    INSERT INTO public.empresa (
        usuario_id, actividad_economica_id, cluster_id, estructura_societaria_id,
        tipo_contribuyente_id, ruc, razon_social, nombre_comercial,
        correo_empresarial, telefono_empresarial, direccion, ciudad, provincia,
        sitio_web, fecha_constitucion, tamano_empresa, etapa_negocio,
        numero_empleados, lleva_contabilidad, declara_impuestos, agente_retencion,
        estado
    ) VALUES (
        :user_id, :activity_id, :cluster_id, :structure_id, :taxpayer_type_id,
        :ruc, :razon_social, :nombre_comercial, :email, :phone, :address,
        :city, :province, :website, :incorporated, CAST(:size AS public.tamano_empresa_enum),
        'INICIO', :employees, :accounting, :declares_taxes, :withholding_agent, 'ACTIVA'
    )
    RETURNING empresa_id, ruc, razon_social, nombre_comercial, estado,
              tamano_empresa::text AS tamano_empresa,
              etapa_negocio::text AS etapa_negocio, created_at::date AS created_at
    """
)
_INSERT_REPRESENTATIVE = text(
    """
    INSERT INTO public.empresa_representante_legal (empresa_id,nombre,cedula)
    VALUES (:company_id,:name,:cedula)
    RETURNING representante_legal_id
    """
)
_FIND_ACTOR = text(
    """
    SELECT role.codigo AS role, usuario.correo
    FROM public.usuario AS usuario
    JOIN public.rol AS role ON role.rol_id=usuario.rol_id
    WHERE usuario.usuario_id=:user_id AND usuario.estado='ACTIVO'
      AND usuario.deleted_at IS NULL AND role.activo
    """
)
_FIND_STRUCTURE = text(
    """
    SELECT estructura_societaria_id FROM public.estructura_societaria
    WHERE estructura_societaria_id=:structure_id AND activo
      AND tipo_persona=CAST(:person_type AS public.tipo_persona_enum)
    """
)
_FIND_TAXPAYER = text(
    """
    SELECT tipo_contribuyente_id, declara_renta
    FROM public.tipo_contribuyente
    WHERE activo AND tipo_persona=CAST(:person_type AS public.tipo_persona_enum)
      AND codigo=:code
    """
)
_FIND_ACTIVITY = text(
    """
    SELECT activity.actividad_economica_id, activity.cluster_predeterminado_id
    FROM public.actividad_economica AS activity
    JOIN public.cluster_industria AS cluster
      ON cluster.cluster_id=activity.cluster_predeterminado_id AND cluster.activo
    WHERE activity.actividad_economica_id=:activity_id AND activity.activo
    """
)
_LIST_COMPANIES = text(
    """
    SELECT company.empresa_id AS id, company.ruc, company.razon_social,
           COALESCE(company.nombre_comercial, company.razon_social) AS nombre_comercial,
           structure.tipo_persona::text AS tipo_persona,
           structure.nombre AS estructura_societaria,
           CASE taxpayer.codigo
             WHEN 'RIMPE_EMPRENDEDOR' THEN 'RIMPE_EMPRENDEDOR'
             WHEN 'RIMPE_NEGOCIO_POPULAR' THEN 'RIMPE_NEGOCIO_POPULAR'
             ELSE 'GENERAL'
           END AS regimen_tributario,
           activity.codigo_ciiu AS actividad_economica_codigo,
           activity.nombre AS actividad_economica_nombre,
           company.fecha_constitucion, company.numero_empleados,
           company.tamano_empresa::text AS tamano_empresa,
           company.etapa_negocio::text AS etapa_negocio,
           COALESCE(company.lleva_contabilidad, false) AS lleva_contabilidad,
           company.agente_retencion,
           company.correo_empresarial, company.telefono_empresarial,
           company.sitio_web, representative.nombre AS representative_name,
           representative.cedula AS representative_id,
           company.provincia, company.ciudad, company.direccion,
           company.created_at::date AS created_at
    FROM public.empresa AS company
    JOIN public.estructura_societaria AS structure
      ON structure.estructura_societaria_id=company.estructura_societaria_id
    JOIN public.tipo_contribuyente AS taxpayer
      ON taxpayer.tipo_contribuyente_id=company.tipo_contribuyente_id
    JOIN public.actividad_economica AS activity
      ON activity.actividad_economica_id=company.actividad_economica_id
    LEFT JOIN public.empresa_representante_legal AS representative
      ON representative.empresa_id=company.empresa_id
    WHERE company.usuario_id=:user_id
    ORDER BY company.created_at, company.empresa_id
    """
)


def _company_size(employee_count: int) -> str:
    if employee_count <= 9:
        return "MICRO"
    if employee_count <= 49:
        return "PEQUENA"
    if employee_count <= 199:
        return "MEDIANA"
    return "GRANDE"


def _taxpayer_code(regime: str, person_type: str) -> str:
    if regime == "GENERAL":
        return "SOCIEDAD_GENERAL" if person_type == "JURIDICA" else "PERSONA_NATURAL_GENERAL"
    if regime not in {"RIMPE_EMPRENDEDOR", "RIMPE_NEGOCIO_POPULAR"}:
        raise UnprocessableError(
            "ONBOARDING_SELECTION_INVALID", "Selecciona un régimen tributario disponible."
        )
    if person_type != "NATURAL":
        raise UnprocessableError(
            "ONBOARDING_SELECTION_INVALID",
            "El régimen seleccionado no está disponible para este tipo de persona.",
        )
    return regime


def _is_duplicate_ruc(exc: IntegrityError) -> bool:
    original = exc.orig
    diagnostic = getattr(original, "diag", None)
    constraint = getattr(diagnostic, "constraint_name", None)
    return constraint == "empresa_ruc_key" or "empresa_ruc_key" in str(original)


async def list_owned_companies(session: AsyncSession, user_id: UUID) -> list[CompanyRecordResponse]:
    actor = (await session.execute(_FIND_ACTOR, {"user_id": user_id})).mappings().one_or_none()
    if actor is None or actor["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "Solo una cuenta Empresa puede consultar sus empresas."
        )
    rows = (await session.execute(_LIST_COMPANIES, {"user_id": user_id})).mappings().all()
    return [
        CompanyRecordResponse(
            id=row["id"],
            ruc=row["ruc"],
            razon_social=row["razon_social"],
            nombre_comercial=row["nombre_comercial"],
            tipo_persona=row["tipo_persona"],
            estructura_societaria=row["estructura_societaria"],
            regimen_tributario=row["regimen_tributario"],
            actividad_economica_codigo=row["actividad_economica_codigo"],
            actividad_economica_nombre=row["actividad_economica_nombre"],
            fecha_constitucion=row["fecha_constitucion"],
            numero_empleados=row["numero_empleados"],
            tamano_empresa=row["tamano_empresa"],
            etapa_negocio=row["etapa_negocio"],
            lleva_contabilidad=row["lleva_contabilidad"],
            agente_retencion=row["agente_retencion"],
            correo_empresarial=row["correo_empresarial"],
            telefono_empresarial=row["telefono_empresarial"],
            sitio_web=row["sitio_web"],
            representante={
                "nombre": row["representative_name"] or "",
                "cedula": row["representative_id"] or "",
            },
            provincia=row["provincia"],
            ciudad=row["ciudad"],
            direccion=row["direccion"],
            created_at=row["created_at"],
        )
        for row in rows
    ]


async def register_company(
    session: AsyncSession,
    user_id: UUID,
    payload: CompanyRegistrationRequest,
    *,
    ip: str | None,
) -> CompanyRegistrationResponse:
    if payload.fecha_constitucion > datetime.now(UTC).date():
        raise UnprocessableError(
            "COMPANY_DATE_IN_FUTURE", "La fecha de constitución no puede ser futura."
        )
    actor = (await session.execute(_FIND_ACTOR, {"user_id": user_id})).mappings().one_or_none()
    if actor is None or actor["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "Solo una cuenta Empresa puede registrar una empresa."
        )
    structure_id = await session.scalar(
        _FIND_STRUCTURE,
        {"structure_id": payload.estructura_societaria_id, "person_type": payload.tipo_persona},
    )
    if structure_id is None:
        raise UnprocessableError(
            "ONBOARDING_SELECTION_INVALID", "La estructura no corresponde al tipo de persona."
        )
    taxpayer = (
        (
            await session.execute(
                _FIND_TAXPAYER,
                {
                    "code": _taxpayer_code(payload.regimen_tributario, payload.tipo_persona),
                    "person_type": payload.tipo_persona,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if taxpayer is None:
        raise UnprocessableError(
            "ONBOARDING_SELECTION_INVALID", "La combinación tributaria no está disponible."
        )
    activity = (
        (await session.execute(_FIND_ACTIVITY, {"activity_id": payload.actividad_economica_id}))
        .mappings()
        .one_or_none()
    )
    if activity is None:
        raise UnprocessableError(
            "ONBOARDING_SELECTION_INVALID", "La actividad económica ya no está disponible."
        )

    try:
        company = (
            (
                await session.execute(
                    _INSERT_COMPANY,
                    {
                        "user_id": user_id,
                        "activity_id": activity["actividad_economica_id"],
                        "cluster_id": activity["cluster_predeterminado_id"],
                        "structure_id": structure_id,
                        "taxpayer_type_id": taxpayer["tipo_contribuyente_id"],
                        "ruc": payload.ruc,
                        "razon_social": payload.razon_social.strip(),
                        "nombre_comercial": payload.nombre_comercial.strip(),
                        "email": str(payload.correo_empresarial).lower(),
                        "phone": payload.telefono_empresarial.strip(),
                        "address": payload.direccion.strip(),
                        "city": payload.ciudad.strip(),
                        "province": payload.provincia.strip(),
                        "website": str(payload.sitio_web).strip() if payload.sitio_web else None,
                        "incorporated": payload.fecha_constitucion,
                        "size": _company_size(payload.numero_empleados),
                        "employees": payload.numero_empleados,
                        "accounting": payload.lleva_contabilidad,
                        "declares_taxes": taxpayer["declara_renta"],
                        "withholding_agent": payload.agente_retencion,
                    },
                )
            )
            .mappings()
            .one()
        )
        representative_id = await session.scalar(
            _INSERT_REPRESENTATIVE,
            {
                "company_id": company["empresa_id"],
                "name": payload.representante.nombre.strip(),
                "cedula": payload.representante.cedula,
            },
        )
        # El número de cédula y cualquier dato del representante se omiten de la auditoría.
        await record_change(
            session,
            table="empresa",
            record_id=company["empresa_id"],
            action="INSERT",
            actor_id=user_id,
            after={
                "ruc": payload.ruc,
                "razon_social": payload.razon_social,
                "nombre_comercial": payload.nombre_comercial,
                "actividad_economica_id": str(activity["actividad_economica_id"]),
                "tamano_empresa": _company_size(payload.numero_empleados),
            },
        )
        await record_change(
            session,
            table="empresa_representante_legal",
            record_id=representative_id,
            action="INSERT",
            actor_id=user_id,
            after={"empresa_id": str(company["empresa_id"])},
        )
        await record_system_log(
            session,
            action="EMPRESA_CREATE",
            module="empresa",
            actor_id=user_id,
            actor_email=actor["correo"],
            ip=ip,
        )
    except IntegrityError as exc:
        if _is_duplicate_ruc(exc):
            raise ConflictError(
                "COMPANY_RUC_ALREADY_REGISTERED", "Ya existe una empresa con ese RUC."
            ) from exc
        raise

    return CompanyRegistrationResponse(
        id=company["empresa_id"],
        ruc=company["ruc"],
        razon_social=company["razon_social"],
        nombre_comercial=company["nombre_comercial"],
        estado=company["estado"],
        tamano_empresa=company["tamano_empresa"],
        etapa_negocio=company["etapa_negocio"],
        created_at=company["created_at"],
        representante={"nombre": payload.representante.nombre.strip()},
    )
