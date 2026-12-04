"""Caso de uso atómico para registrar una empresa desde el asistente."""

from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change, record_system_log
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnprocessableError,
)
from app.modules.billing.entitlements import enforce_limit
from app.modules.companies.schemas import (
    CompanyPatchRequest,
    CompanyRecordResponse,
    CompanyRegistrationRequest,
    CompanyRegistrationResponse,
)
from app.modules.identity.company_onboarding import (
    ensure_company_registration_allowed,
    mark_company_registered,
)
from app.modules.obligations.instances import reconcile_company_obligations

_INSERT_COMPANY = text(
    """
    INSERT INTO public.empresa (
        usuario_id, actividad_economica_id, cluster_id, estructura_societaria_id,
        tipo_contribuyente_id, ruc, razon_social, nombre_comercial,
        correo_empresarial, telefono_empresarial, direccion, ciudad, provincia,
        sitio_web, fecha_constitucion, tamano_empresa, etapa_negocio,
        numero_empleados, ventas_anuales, periodo_ventas_anuales,
        fuente_clasificacion_tamano, lleva_contabilidad, declara_impuestos,
        agente_retencion, estado
    ) VALUES (
        :user_id, :activity_id, :cluster_id, :structure_id, :taxpayer_type_id,
        :ruc, :razon_social, :nombre_comercial, :email, :phone, :address,
        :city, :province, :website, :incorporated, CAST(:size AS public.tamano_empresa_enum),
        'INICIO', :employees, :annual_sales, :sales_period, :size_source,
        :accounting, :declares_taxes, :withholding_agent, 'ACTIVA'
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
    SELECT tipo_contribuyente_id, declara_renta, obligado_contabilidad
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
           structure.estructura_societaria_id,
           activity.actividad_economica_id,
           company.estado,
           COALESCE(
               company.empresa_id=:active_company_id AND company.estado='ACTIVA', false
           ) AS is_active,
           CASE taxpayer.codigo
             WHEN 'RIMPE_EMPRENDEDOR' THEN 'RIMPE_EMPRENDEDOR'
             WHEN 'RIMPE_EMPRENDEDOR_SOCIEDAD' THEN 'RIMPE_EMPRENDEDOR'
             WHEN 'RIMPE_NEGOCIO_POPULAR' THEN 'RIMPE_NEGOCIO_POPULAR'
             ELSE 'GENERAL'
           END AS regimen_tributario,
           activity.codigo_ciiu AS actividad_economica_codigo,
           activity.nombre AS actividad_economica_nombre,
           company.fecha_constitucion, company.numero_empleados,
           company.ventas_anuales, company.periodo_ventas_anuales,
           company.fuente_clasificacion_tamano,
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


_ECUADOR_TIMEZONE = ZoneInfo("America/Guayaquil")


@dataclass(frozen=True)
class CompanySizeClassification:
    tamano_empresa: str
    criterio: str
    periodo: int | None


def _today_in_ecuador(now: datetime | None = None) -> date:
    """Business dates follow Ecuador mainland time, not the API server's UTC day."""
    return (now or datetime.now(UTC)).astimezone(_ECUADOR_TIMEZONE).date()


def _classify_company_size(
    employee_count: int,
    annual_sales: Decimal | None = None,
    sales_period: int | None = None,
) -> CompanySizeClassification:
    """Prefer latest declared annual sales; use headcount only when sales are unavailable/zero."""
    if annual_sales is not None and annual_sales > 0:
        if annual_sales <= Decimal("100000"):
            size = "MICRO"
        elif annual_sales <= Decimal("1000000"):
            size = "PEQUENA"
        elif annual_sales <= Decimal("5000000"):
            size = "MEDIANA"
        else:
            size = "GRANDE"
        return CompanySizeClassification(size, "VENTAS_ANUALES_DECLARADAS", sales_period)
    if employee_count <= 9:
        size = "MICRO"
    elif employee_count <= 49:
        size = "PEQUENA"
    elif employee_count <= 199:
        size = "MEDIANA"
    else:
        size = "GRANDE"
    return CompanySizeClassification(size, "PERSONAL_REGISTRADO", sales_period)


def _company_size(employee_count: int) -> str:
    """Compatibility helper for existing code that only has headcount."""
    return _classify_company_size(employee_count).tamano_empresa


def _taxpayer_code(regime: str, person_type: str) -> str:
    if regime == "GENERAL":
        return "SOCIEDAD_GENERAL" if person_type == "JURIDICA" else "PERSONA_NATURAL_GENERAL"
    if regime not in {"RIMPE_EMPRENDEDOR", "RIMPE_NEGOCIO_POPULAR"}:
        raise UnprocessableError(
            "ONBOARDING_SELECTION_INVALID", "Selecciona un régimen tributario disponible."
        )
    if regime == "RIMPE_NEGOCIO_POPULAR" and person_type != "NATURAL":
        raise UnprocessableError(
            "ONBOARDING_SELECTION_INVALID",
            "El régimen seleccionado no está disponible para este tipo de persona.",
        )
    if regime == "RIMPE_EMPRENDEDOR" and person_type == "JURIDICA":
        return "RIMPE_EMPRENDEDOR_SOCIEDAD"
    return regime


def _is_duplicate_ruc(exc: IntegrityError) -> bool:
    original = exc.orig
    diagnostic = getattr(original, "diag", None)
    constraint = getattr(diagnostic, "constraint_name", None)
    return constraint == "empresa_ruc_key" or "empresa_ruc_key" in str(original)


async def list_owned_companies(
    session: AsyncSession, user_id: UUID, active_company_id: UUID | None
) -> list[CompanyRecordResponse]:
    actor = (await session.execute(_FIND_ACTOR, {"user_id": user_id})).mappings().one_or_none()
    if actor is None or actor["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "Solo una cuenta Empresa puede consultar sus empresas."
        )
    rows = (
        (
            await session.execute(
                _LIST_COMPANIES, {"user_id": user_id, "active_company_id": active_company_id}
            )
        )
        .mappings()
        .all()
    )
    return [
        CompanyRecordResponse(
            id=row["id"],
            ruc=row["ruc"],
            razon_social=row["razon_social"],
            nombre_comercial=row["nombre_comercial"],
            tipo_persona=row["tipo_persona"],
            estructura_societaria=row["estructura_societaria"],
            estructura_societaria_id=row["estructura_societaria_id"],
            actividad_economica_id=row["actividad_economica_id"],
            estado=row["estado"],
            is_active=row["is_active"],
            regimen_tributario=row["regimen_tributario"],
            actividad_economica_codigo=row["actividad_economica_codigo"],
            actividad_economica_nombre=row["actividad_economica_nombre"],
            fecha_constitucion=row["fecha_constitucion"],
            numero_empleados=row["numero_empleados"],
            tamano_empresa=row["tamano_empresa"],
            ventas_anuales=row["ventas_anuales"],
            periodo_ventas_anuales=row["periodo_ventas_anuales"],
            fuente_clasificacion_tamano=row["fuente_clasificacion_tamano"],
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
    session_id: UUID,
    ip: str | None,
) -> CompanyRegistrationResponse:
    if payload.fecha_constitucion > _today_in_ecuador():
        raise UnprocessableError(
            "COMPANY_DATE_IN_FUTURE",
            "La fecha de constitución no puede ser futura en Ecuador.",
            field_errors={
                "fecha_constitucion": ["La fecha de constitución no puede ser futura en Ecuador."]
            },
        )
    if (
        payload.periodo_ventas_anuales is not None
        and payload.periodo_ventas_anuales > _today_in_ecuador().year
    ):
        raise UnprocessableError(
            "COMPANY_SALES_PERIOD_IN_FUTURE",
            "El ejercicio de ventas no puede ser un año futuro.",
            field_errors={
                "periodo_ventas_anuales": ["El ejercicio de ventas no puede ser un año futuro."]
            },
        )
    actor = (await session.execute(_FIND_ACTOR, {"user_id": user_id})).mappings().one_or_none()
    if actor is None or actor["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "Solo una cuenta Empresa puede registrar una empresa."
        )
    await ensure_company_registration_allowed(session, user_id)
    # Serialize quota checks per owner so concurrent requests cannot exceed
    # the plan's company limit.
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"), {"key": str(user_id)}
    )
    current_companies = await session.scalar(
        text("SELECT count(*) FROM public.empresa WHERE usuario_id=:user_id AND estado='ACTIVA'"),
        {"user_id": user_id},
    )
    await enforce_limit(session, user_id, "EMPRESAS", int(current_companies or 0))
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
    if taxpayer["obligado_contabilidad"] and not payload.lleva_contabilidad:
        raise UnprocessableError(
            "COMPANY_ACCOUNTING_REQUIRED",
            "Las sociedades deben llevar contabilidad.",
            field_errors={"lleva_contabilidad": ["Las sociedades deben llevar contabilidad."]},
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

    classification = _classify_company_size(
        payload.numero_empleados, payload.ventas_anuales, payload.periodo_ventas_anuales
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
                        "size": classification.tamano_empresa,
                        "employees": payload.numero_empleados,
                        "annual_sales": payload.ventas_anuales,
                        "sales_period": payload.periodo_ventas_anuales,
                        "size_source": classification.criterio,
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
        await session.execute(
            text(
                "UPDATE public.sesion_usuario SET empresa_activa_id=:company_id "
                "WHERE sesion_id=:session_id AND usuario_id=:user_id"
            ),
            {"company_id": company["empresa_id"], "session_id": session_id, "user_id": user_id},
        )
        await mark_company_registered(session, user_id, company["empresa_id"])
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
                "tamano_empresa": classification.tamano_empresa,
                "fuente_clasificacion_tamano": classification.criterio,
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
        regimen_tributario=payload.regimen_tributario,
        tamano_empresa=company["tamano_empresa"],
        ventas_anuales=payload.ventas_anuales,
        periodo_ventas_anuales=payload.periodo_ventas_anuales,
        fuente_clasificacion_tamano=classification.criterio,
        etapa_negocio=company["etapa_negocio"],
        created_at=company["created_at"],
        representante={"nombre": payload.representante.nombre.strip()},
        active_company_id=company["empresa_id"],
    )


async def activate_company(
    session: AsyncSession, user_id: UUID, session_id: UUID, company_id: UUID
) -> UUID:
    row = (
        (
            await session.execute(
                text("SELECT usuario_id, estado FROM public.empresa WHERE empresa_id=:id"),
                {"id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None or row["usuario_id"] != user_id:
        raise NotFoundError("COMPANY_NOT_FOUND", "No encontramos la empresa solicitada.")
    if row["estado"] != "ACTIVA":
        raise ConflictError("COMPANY_NOT_ACTIVE", "Solo se puede activar una empresa vigente.")
    result = await session.execute(
        text(
            "UPDATE public.sesion_usuario SET empresa_activa_id=:company_id "
            "WHERE sesion_id=:session_id AND usuario_id=:user_id AND revocada=false "
            "AND fecha_cierre IS NULL RETURNING sesion_id"
        ),
        {"company_id": company_id, "session_id": session_id, "user_id": user_id},
    )
    if result.scalar_one_or_none() is None:
        raise NotFoundError("SESSION_NOT_FOUND", "La sesión ya no está disponible.")
    actor = (await session.execute(_FIND_ACTOR, {"user_id": user_id})).mappings().one_or_none()
    await record_system_log(
        session,
        action="COMPANY_CONTEXT_ACTIVATE",
        module="empresa",
        actor_id=user_id,
        actor_email=actor["correo"] if actor is not None else None,
    )
    return company_id


async def update_company(
    session: AsyncSession, user_id: UUID, company_id: UUID, payload: CompanyPatchRequest
) -> CompanyRecordResponse:
    values = payload.model_dump(exclude_unset=True)
    values.pop("confirmar_datos_sensibles", None)
    if not values:
        raise UnprocessableError("COMPANY_UPDATE_EMPTY", "Envía al menos un dato para actualizar.")
    sensitive = {
        "estructura_societaria_id",
        "regimen_tributario",
        "actividad_economica_id",
        "fecha_constitucion",
        "numero_empleados",
        "ventas_anuales",
        "periodo_ventas_anuales",
        "lleva_contabilidad",
        "agente_retencion",
        "representante",
    }
    current = (
        (
            await session.execute(
                text(
                    "SELECT razon_social,nombre_comercial,estructura_societaria_id,"
                    "(SELECT tipo_persona::text FROM public.estructura_societaria "
                    "WHERE estructura_societaria_id=empresa.estructura_societaria_id) "
                    "AS tipo_persona,"
                    "(SELECT CASE WHEN codigo IN ('RIMPE_EMPRENDEDOR',"
                    "'RIMPE_EMPRENDEDOR_SOCIEDAD','RIMPE_NEGOCIO_POPULAR') "
                    "THEN codigo ELSE regimen_tributario END FROM public.tipo_contribuyente "
                    "WHERE tipo_contribuyente_id=empresa.tipo_contribuyente_id) AS regimen_actual,"
                    "actividad_economica_id,fecha_constitucion,numero_empleados,"
                    "ventas_anuales,periodo_ventas_anuales,fuente_clasificacion_tamano,"
                    "lleva_contabilidad,agente_retencion,correo_empresarial,"
                    "telefono_empresarial,sitio_web,provincia,ciudad,direccion "
                    "FROM public.empresa WHERE empresa_id=:id AND usuario_id=:user_id"
                ),
                {"id": company_id, "user_id": user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if current is None:
        raise NotFoundError("COMPANY_NOT_FOUND", "No encontramos la empresa solicitada.")
    if sensitive.intersection(values) and not payload.confirmar_datos_sensibles:
        raise ConflictError(
            "COMPANY_SENSITIVE_CONFIRMATION_REQUIRED",
            "Confirma los cambios que pueden afectar el diagnóstico tributario.",
        )
    if (
        "fecha_constitucion" in values
        and values["fecha_constitucion"] is not None
        and values["fecha_constitucion"] > _today_in_ecuador()
    ):
        raise UnprocessableError(
            "COMPANY_DATE_IN_FUTURE",
            "La fecha de constitución no puede ser futura en Ecuador.",
            field_errors={
                "fecha_constitucion": ["La fecha de constitución no puede ser futura en Ecuador."]
            },
        )
    person_type = current["tipo_persona"]
    if "estructura_societaria_id" in values:
        selected_structure = (
            (
                await session.execute(
                    text(
                        "SELECT estructura_societaria_id,tipo_persona::text AS tipo_persona "
                        "FROM public.estructura_societaria "
                        "WHERE estructura_societaria_id=:id AND activo"
                    ),
                    {"id": values["estructura_societaria_id"]},
                )
            )
            .mappings()
            .one_or_none()
        )
        if selected_structure is None:
            raise UnprocessableError(
                "ONBOARDING_SELECTION_INVALID", "La estructura no está disponible."
            )
        person_type = selected_structure["tipo_persona"]
    activity_update = None
    if "actividad_economica_id" in values:
        activity_update = (
            (
                await session.execute(
                    _FIND_ACTIVITY, {"activity_id": values["actividad_economica_id"]}
                )
            )
            .mappings()
            .one_or_none()
        )
        if activity_update is None:
            raise UnprocessableError(
                "ONBOARDING_SELECTION_INVALID", "La actividad no está disponible."
            )
    taxpayer = None
    if (
        "regimen_tributario" in values
        or "estructura_societaria_id" in values
        or "lleva_contabilidad" in values
        or "ventas_anuales" in values
        or "periodo_ventas_anuales" in values
    ):
        taxpayer = (
            (
                await session.execute(
                    _FIND_TAXPAYER,
                    {
                        "code": _taxpayer_code(
                            values.get("regimen_tributario", current["regimen_actual"]),
                            person_type,
                        ),
                        "person_type": person_type,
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
        if taxpayer["obligado_contabilidad"] and values.get("lleva_contabilidad") is False:
            raise UnprocessableError(
                "COMPANY_ACCOUNTING_REQUIRED",
                "Las sociedades deben llevar contabilidad.",
                field_errors={"lleva_contabilidad": ["Las sociedades deben llevar contabilidad."]},
            )
    fields = {
        "razon_social": "razon_social",
        "nombre_comercial": "nombre_comercial",
        "estructura_societaria_id": "estructura_societaria_id",
        "actividad_economica_id": "actividad_economica_id",
        "fecha_constitucion": "fecha_constitucion",
        "numero_empleados": "numero_empleados",
        "ventas_anuales": "ventas_anuales",
        "periodo_ventas_anuales": "periodo_ventas_anuales",
        "lleva_contabilidad": "lleva_contabilidad",
        "agente_retencion": "agente_retencion",
        "correo_empresarial": "correo_empresarial",
        "telefono_empresarial": "telefono_empresarial",
        "sitio_web": "sitio_web",
        "provincia": "provincia",
        "ciudad": "ciudad",
        "direccion": "direccion",
    }
    if (
        taxpayer is not None
        and taxpayer["obligado_contabilidad"]
        and current["lleva_contabilidad"] is False
        and "lleva_contabilidad" not in values
    ):
        values["lleva_contabilidad"] = True
    assignments = [f"{column}=:{key}" for key, column in fields.items() if key in values]
    params = {key: value for key, value in values.items() if key in fields}
    next_sales = values.get("ventas_anuales", current["ventas_anuales"])
    next_sales_period = values.get("periodo_ventas_anuales", current["periodo_ventas_anuales"])
    if (next_sales is None) != (next_sales_period is None):
        raise UnprocessableError(
            "COMPANY_SALES_PERIOD_REQUIRED",
            "Indica el ejercicio junto con las ventas, o deja ambos datos vacíos.",
            field_errors={
                "ventas_anuales": [
                    "Indica el ejercicio junto con las ventas, o deja ambos vacíos."
                ],
                "periodo_ventas_anuales": [
                    "Indica el ejercicio junto con las ventas, o deja ambos vacíos."
                ],
            },
        )
    if next_sales_period is not None and next_sales_period > _today_in_ecuador().year:
        raise UnprocessableError(
            "COMPANY_SALES_PERIOD_IN_FUTURE",
            "El ejercicio de ventas no puede ser un año futuro.",
            field_errors={
                "periodo_ventas_anuales": ["El ejercicio de ventas no puede ser un año futuro."]
            },
        )
    if activity_update is not None:
        assignments.append("cluster_id=:cluster_id")
        params["cluster_id"] = activity_update["cluster_predeterminado_id"]
    if "regimen_tributario" in values or "estructura_societaria_id" in values:
        if taxpayer is None:
            raise UnprocessableError(
                "ONBOARDING_SELECTION_INVALID", "La combinación tributaria no está disponible."
            )
        assignments.extend(["tipo_contribuyente_id=:taxpayer_id", "declara_impuestos=:declares"])
        params.update(
            {
                "taxpayer_id": taxpayer["tipo_contribuyente_id"],
                "declares": taxpayer["declara_renta"],
            }
        )
    if "representante" in payload.model_fields_set and payload.representante is not None:
        rep = payload.representante
        previous_rep = (
            (
                await session.execute(
                    text(
                        "SELECT representante_legal_id,nombre "
                        "FROM public.empresa_representante_legal "
                        "WHERE empresa_id=:id"
                    ),
                    {"id": company_id},
                )
            )
            .mappings()
            .one_or_none()
        )
        representative_record_id = await session.scalar(
            text(
                "INSERT INTO public.empresa_representante_legal (empresa_id,nombre,cedula) "
                "VALUES (:id,:nombre,:cedula) ON CONFLICT (empresa_id) DO UPDATE "
                "SET nombre=excluded.nombre,cedula=excluded.cedula "
                "RETURNING representante_legal_id"
            ),
            {"id": company_id, "nombre": rep.nombre, "cedula": rep.cedula},
        )
        await record_change(
            session,
            table="empresa_representante_legal",
            record_id=representative_record_id,
            action="UPDATE" if previous_rep is not None else "INSERT",
            actor_id=user_id,
            before={"nombre": previous_rep["nombre"]} if previous_rep is not None else None,
            after={"empresa_id": str(company_id), "nombre": rep.nombre.strip()},
        )
        values["representante"] = {"nombre": rep.nombre}
    if assignments:
        if {"numero_empleados", "ventas_anuales", "periodo_ventas_anuales"}.intersection(values):
            classification = _classify_company_size(
                values.get("numero_empleados", current["numero_empleados"] or 0),
                next_sales,
                next_sales_period,
            )
            assignments.extend(
                [
                    "tamano_empresa=CAST(:size AS public.tamano_empresa_enum)",
                    "fuente_clasificacion_tamano=:size_source",
                ]
            )
            params["size"] = classification.tamano_empresa
            params["size_source"] = classification.criterio
        params.update({"id": company_id, "user_id": user_id})
        # Column names come only from the static allowlist above; user input stays bound.
        await session.execute(
            text(  # noqa: S608
                f"UPDATE public.empresa SET {', '.join(assignments)} "  # noqa: S608
                "WHERE empresa_id=:id AND usuario_id=:user_id"
            ),
            params,
        )
    if sensitive.intersection(values):
        await reconcile_company_obligations(
            session,
            user_id,
            company_id,
            effective_on=_today_in_ecuador(),
        )
    before = {key: current[key] for key in current if key in fields}
    after = dict(before)
    for key, value in values.items():
        if key in fields:
            after[key] = (
                str(value)
                if isinstance(value, UUID)
                else (value.isoformat() if hasattr(value, "isoformat") else value)
            )
    if {"numero_empleados", "ventas_anuales", "periodo_ventas_anuales"}.intersection(values):
        classification = _classify_company_size(
            values.get("numero_empleados", current["numero_empleados"] or 0),
            next_sales,
            next_sales_period,
        )
        after["tamano_empresa"] = classification.tamano_empresa
        after["fuente_clasificacion_tamano"] = classification.criterio

    def audit_value(value: object) -> object:
        if isinstance(value, UUID):
            return str(value)
        if isinstance(value, Decimal):
            return str(value)
        if hasattr(value, "isoformat"):
            return value.isoformat()
        return value

    await record_change(
        session,
        table="empresa",
        record_id=company_id,
        action="UPDATE",
        actor_id=user_id,
        before={key: audit_value(value) for key, value in before.items()},
        after={key: audit_value(value) for key, value in after.items()},
    )
    await session.flush()
    rows = await list_owned_companies(session, user_id, None)
    return next(item for item in rows if item.id == company_id)
