"""Create local, fictional data for SAFE demo personas and company accounts.

Run from the repository root with ``python backend/scripts/seed_demo.py``.
This script refuses every database except local ``safe_dev`` and ``safe_test``.
The optional ``--reset-runtime`` is limited to ``safe_dev`` and clears runtime
rows while preserving migration-owned catalogs before recreating the demo.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import sys
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from urllib.parse import quote
from uuid import NAMESPACE_URL, UUID, uuid5
from zoneinfo import ZoneInfo

from argon2 import PasswordHasher, Type
from sqlalchemy import bindparam, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings, to_async_url  # noqa: E402
from app.modules.finance.drafts import confirm_financial_record, save_financial_draft  # noqa: E402
from app.modules.identity.totp import new_secret  # noqa: E402
from app.modules.obligations.calendar import normalize_holiday_location_key  # noqa: E402
from app.modules.simulations.execution import create_simulation  # noqa: E402


@dataclass(frozen=True, slots=True)
class DemoAccount:
    email: str
    password: str
    role: str
    first_name: str
    last_name: str
    phone: str


DEMO_ACCOUNTS = (
    DemoAccount(
        "empresa@safe.ec", "EmpresaSAFE2026!", "EMPRESA", "Camila", "Andrade", "+593 99 100 2001"
    ),
    DemoAccount(
        "empresa-vacia@safe.ec",
        "EmpresaSAFE2026!",
        "EMPRESA",
        "Empresa",
        "Vacía",
        "+593 99 100 2004",
    ),
    DemoAccount(
        "colaborador@safe.ec",
        "ColaboradorSAFE2026!",
        "COLABORADOR",
        "Valeria",
        "Mendoza",
        "+593 99 100 2002",
    ),
    DemoAccount(
        "colaborador-vacio@safe.ec",
        "ColaboradorSAFE2026!",
        "COLABORADOR",
        "Colaborador",
        "Sin perfil",
        "+593 99 100 2005",
    ),
    DemoAccount(
        "admin@safe.ec",
        "AdministradorSAFE2026!",
        "ADMIN",
        "Diego",
        "Vega",
        "+593 99 100 2003",
    ),
)

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
PG_CONNECTION_OVERRIDES = (
    "PGHOST",
    "PGHOSTADDR",
    "PGSERVICE",
    "PGSERVICEFILE",
    "PGPORT",
    "PGDATABASE",
)

# These lists are deliberately exhaustive. A schema change must be reviewed
# before the reset option is allowed to clear the new table.
RUNTIME_TABLES = (
    "aceptacion_legal",
    "auditoria_cambio",
    "ejecucion_movimiento_caja",
    "cita",
    "cita_reprogramacion",
    "colaborador",
    "colaborador_especialidad",
    "comunicado",
    "cuenta_importacion_empresa",
    "detalle_diagnostico",
    "diagnostico_empresarial",
    "empresa",
    "empresa_representante_legal",
    "entrada_simulacion",
    "evento_pago_mock",
    "horario_disponibilidad",
    "incidencia",
    "indicador_principal_empresa",
    "log_sistema",
    "metodo_pago",
    "movimiento_caja",
    "norma_legal",
    "onboarding_empresa",
    "notificacion_colaborador",
    "notificacion_empresa",
    "obligacion_empresa",
    "obligacion_empresa_revision",
    "outbox_event",
    "pago",
    "parametro_normativo",
    "postulacion_archivo",
    "postulacion_profesional",
    "preferencia_notificacion_colaborador",
    "preferencia_usuario",
    "registro_financiero",
    "regla_obligacion",
    "resena_colaborador",
    "resultado_indicador",
    "resultado_simulacion",
    "servicio_profesional",
    "sesion_usuario",
    "simulacion",
    "saldo_inicial_caja",
    "solicitud_contacto_publica",
    "solicitud_contacto",
    "solicitud_eliminacion_cuenta",
    "suscripcion",
    "token_usuario",
    "usuario",
    "valor_financiero",
    "video_tutorial",
)

KEEP_TABLES = (
    "actividad_economica",
    "alembic_version",
    "benchmark_indicador",
    "cluster_concepto_financiero",
    "cluster_indicador",
    "cluster_industria",
    "concepto_financiero",
    "documento_legal",
    "escenario_simulacion",
    "especialidad_profesional",
    "estructura_societaria",
    "indicador",
    "magnitud_derivada",
    "metodologia_salud",
    "modulo",
    "obligacion",
    "permiso",
    "plan",
    "plan_limite",
    "plan_modulo",
    "resultado_escenario",
    "rol",
    "rol_permiso",
    "hiring_detail_migration_backup",
    "simulation_parameters_migration_backup",
    "tipo_contribuyente",
    "variable_escenario",
)

SCENARIO_CHILD_TABLES = ("resultado_escenario", "variable_escenario")
PASSWORD_HASHER = PasswordHasher(type=Type.ID)


# Datos de demostración, no oficiales: capitales provinciales sin feriados locales
# cargados y feriados nacionales 2026-2027 aproximados para probar el calendario.
DEMO_PROVINCIAL_CAPITALS = (
    ("Azuay", "Cuenca"),
    ("Bolívar", "Guaranda"),
    ("Cañar", "Azogues"),
    ("Carchi", "Tulcán"),
    ("Chimborazo", "Riobamba"),
    ("Cotopaxi", "Latacunga"),
    ("El Oro", "Machala"),
    ("Esmeraldas", "Esmeraldas"),
    ("Galápagos", "Puerto Baquerizo Moreno"),
    ("Guayas", "Guayaquil"),
    ("Imbabura", "Ibarra"),
    ("Loja", "Loja"),
    ("Los Ríos", "Babahoyo"),
    ("Manabí", "Portoviejo"),
    ("Morona Santiago", "Macas"),
    ("Napo", "Tena"),
    ("Orellana", "Puerto Francisco de Orellana"),
    ("Pastaza", "Puyo"),
    ("Pichincha", "Quito"),
    ("Santa Elena", "Santa Elena"),
    ("Santo Domingo de los Tsáchilas", "Santo Domingo"),
    ("Sucumbíos", "Nueva Loja"),
    ("Tungurahua", "Ambato"),
    ("Zamora Chinchipe", "Zamora"),
)
DEMO_NATIONAL_HOLIDAYS = [
    "2026-01-01",
    "2026-02-16",
    "2026-02-17",
    "2026-04-03",
    "2026-05-01",
    "2026-05-25",
    "2026-08-10",
    "2026-10-09",
    "2026-11-02",
    "2026-11-03",
    "2026-12-25",
    "2027-01-01",
    "2027-02-08",
    "2027-02-09",
    "2027-03-26",
    "2027-05-01",
    "2027-05-24",
    "2027-08-10",
    "2027-10-08",
    "2027-11-02",
    "2027-11-03",
    "2027-12-25",
]


def demo_holiday_calendar() -> dict[str, object]:
    covered = [normalize_holiday_location_key(*place) for place in DEMO_PROVINCIAL_CAPITALS]
    return {
        "version": "demo-2026-2027",
        "desde": "2026-01-01",
        "hasta": "2027-12-31",
        "feriados_nacionales": DEMO_NATIONAL_HOLIDAYS,
        "feriados_locales": {location: [] for location in covered},
        "localidades_cubiertas": covered,
    }


def validate_seed_target(
    target: str,
    database: str,
    environment: str,
    host: str | None,
    *,
    query_params: dict[str, Any] | None = None,
) -> None:
    """Fail closed unless the selected SAFE database is on loopback."""
    allowed = {
        ("dev", "safe_dev", "local"),
        ("test", "safe_test", "local"),
        ("test", "safe_test", "test"),
    }
    if (target, database, environment) not in allowed:
        raise SystemExit(
            "El seeder solo permite --target dev sobre safe_dev/local o "
            "--target test sobre safe_test/local o safe_test/test."
        )
    if host is None or host.lower() not in LOOPBACK_HOSTS:
        raise SystemExit("El seeder solo permite bases PostgreSQL locales en loopback.")
    params = query_params or {}
    if "hostaddr" in params or "service" in params or "servicefile" in params:
        raise SystemExit("La URL no puede redirigir la conexión con hostaddr o service.")


def validate_connection_overrides(environ: dict[str, str] | os._Environ[str] = os.environ) -> None:
    """Reject libpq variables that could silently redirect a local URL."""
    found = [name for name in PG_CONNECTION_OVERRIDES if environ.get(name)]
    if found:
        raise SystemExit(
            "El seeder no permite overrides de conexión PostgreSQL: " + ", ".join(found)
        )


def stable_id(name: str) -> UUID:
    return uuid5(NAMESPACE_URL, f"safe-demo-seed:{name}")


def month_start(offset: int) -> date:
    today = date.today()
    month_index = today.year * 12 + today.month - 1 + offset
    year, month_zero_based = divmod(month_index, 12)
    return date(year, month_zero_based + 1, 1)


async def scalar(session: AsyncSession, sql: str, params: dict[str, object] | None = None) -> Any:
    return await session.scalar(text(sql), params or {})


async def demo_account_ids(session: AsyncSession) -> dict[str, UUID]:
    rows = (
        await session.execute(
            text(
                "SELECT lower(correo),usuario_id FROM public.usuario "
                "WHERE lower(correo)=ANY(:emails)"
            ),
            {"emails": [account.email for account in DEMO_ACCOUNTS]},
        )
    ).all()
    return dict(rows)


async def table_row_counts(session: AsyncSession, tables: tuple[str, ...]) -> dict[str, int]:
    allowed_tables = set(RUNTIME_TABLES) | set(KEEP_TABLES)
    if set(tables) - allowed_tables:
        raise ValueError("Solo se permite contar tablas del inventario SAFE conocido.")
    return {
        table: int(
            await scalar(session, f'SELECT count(*) FROM public."{table}"')  # noqa: S608
        )
        for table in tables
    }


async def reset_runtime_data(session: AsyncSession) -> None:
    tables = (
        (
            await session.execute(
                text(
                    "SELECT table_name FROM information_schema.tables "
                    "WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name"
                )
            )
        )
        .scalars()
        .all()
    )
    classified = set(RUNTIME_TABLES) | set(KEEP_TABLES)
    unexpected = set(tables) - classified
    missing = classified - set(tables)
    if unexpected or missing:
        raise RuntimeError(
            "No se puede limpiar con un esquema no reconocido. "
            f"Tablas nuevas={sorted(unexpected)}, tablas ausentes={sorted(missing)}"
        )

    before = await table_row_counts(session, KEEP_TABLES)
    old_user_ids = (
        (await session.execute(text("SELECT usuario_id FROM public.usuario"))).scalars().all()
    )
    authored_scenarios: list[UUID] = []
    if old_user_ids:
        authored_scenarios = (
            (
                await session.execute(
                    text(
                        "SELECT escenario_id FROM public.escenario_simulacion "
                        "WHERE created_by=ANY(:user_ids) OR updated_by=ANY(:user_ids)"
                    ).bindparams(bindparam("user_ids", type_=ARRAY(PGUUID(as_uuid=True)))),
                    {"user_ids": old_user_ids},
                )
            )
            .scalars()
            .all()
        )

    # Clear dependent rows first. Individual user DELETEs then let catalog
    # foreign keys apply ON DELETE SET NULL to author columns.
    truncated_tables = tuple(table for table in RUNTIME_TABLES if table != "usuario")
    table_sql = ", ".join(f'public."{table}"' for table in truncated_tables)
    await session.execute(text(f"TRUNCATE TABLE {table_sql} RESTART IDENTITY"))

    if authored_scenarios:
        for table in SCENARIO_CHILD_TABLES:
            await session.execute(
                text(
                    f'DELETE FROM public."{table}" WHERE escenario_id=ANY(:ids)'  # noqa: S608
                ).bindparams(bindparam("ids", type_=ARRAY(PGUUID(as_uuid=True)))),
                {"ids": authored_scenarios},
            )
        await session.execute(
            text("DELETE FROM public.escenario_simulacion WHERE escenario_id=ANY(:ids)").bindparams(
                bindparam("ids", type_=ARRAY(PGUUID(as_uuid=True)))
            ),
            {"ids": authored_scenarios},
        )

    await session.execute(text("DELETE FROM public.usuario"))

    # A prior browser fixture added a marker to the ESENCIAL plan description.
    await session.execute(
        text(
            "UPDATE public.plan SET descripcion=regexp_replace(descripcion,' \\(QA\\)$',''), "
            "updated_by=NULL,updated_at=clock_timestamp() WHERE codigo='ESENCIAL'"
        )
    )

    after = await table_row_counts(session, KEEP_TABLES)
    allowed_catalog_changes = {"escenario_simulacion", *SCENARIO_CHILD_TABLES}
    changed = {
        table: (before[table], after[table])
        for table in KEEP_TABLES
        if before[table] != after[table] and table not in allowed_catalog_changes
    }
    if changed:
        raise RuntimeError(f"La limpieza modificó catálogos de referencia: {changed}")
    remaining = await table_row_counts(session, RUNTIME_TABLES)
    not_empty = {table: count for table, count in remaining.items() if count}
    if not_empty:
        raise RuntimeError(f"La limpieza no dejó vacías las tablas de operación: {not_empty}")


async def insert_accounts(
    session: AsyncSession, settings: Settings
) -> tuple[dict[str, UUID], str | None]:
    ids = await demo_account_ids(session)
    missing_accounts = [account for account in DEMO_ACCOUNTS if account.email not in ids]
    if not missing_accounts:
        return ids, None

    role_ids = dict(
        (await session.execute(text("SELECT codigo,rol_id FROM public.rol WHERE activo"))).all()
    )
    for account in missing_accounts:
        if account.role not in role_ids:
            raise RuntimeError(f"No existe el rol requerido por el demo: {account.role}")

    admin_secret = (
        new_secret() if any(account.role == "ADMIN" for account in missing_accounts) else None
    )
    encryption_key = ""
    if admin_secret:
        encryption_key = (
            settings.mfa_encryption_key.get_secret_value() if settings.mfa_encryption_key else ""
        )
        if len(encryption_key) < 32:
            raise RuntimeError(
                "SAFE_MFA_ENCRYPTION_KEY debe tener al menos 32 caracteres para el admin."
            )

    for account in missing_accounts:
        user_id = stable_id(f"user:{account.email}")
        ids[account.email] = user_id
        is_admin = account.role == "ADMIN"
        await session.execute(
            text(
                "INSERT INTO public.usuario "
                "(usuario_id,rol_id,nombres,apellidos,correo,telefono,pais,ciudad,password_hash,"
                "correo_verificado,mfa_habilitado,mfa_secret_enc,estado) "
                "VALUES (:id,:role,:first,:last,:email,:phone,'Ecuador','Quito',:password_hash,"
                "true,:mfa_enabled,"
                "CASE WHEN :mfa_enabled THEN pgp_sym_encrypt(:mfa_secret,:encryption_key) "
                "ELSE NULL END,'ACTIVO')"
            ),
            {
                "id": user_id,
                "role": role_ids[account.role],
                "first": account.first_name,
                "last": account.last_name,
                "email": account.email,
                "phone": account.phone,
                "password_hash": PASSWORD_HASHER.hash(account.password),
                "mfa_enabled": is_admin,
                "mfa_secret": admin_secret if is_admin else "",
                "encryption_key": encryption_key,
            },
        )

    return ids, admin_secret


async def insert_company(session: AsyncSession, company_user_id: UUID) -> UUID:
    refs = (
        (
            await session.execute(
                text(
                    "SELECT activity.actividad_economica_id,activity.cluster_predeterminado_id,"
                    "structure.estructura_societaria_id,tax.tipo_contribuyente_id "
                    "FROM public.actividad_economica activity "
                    "JOIN public.estructura_societaria structure ON structure.codigo='CIA_LTDA' "
                    "JOIN public.tipo_contribuyente tax ON tax.codigo='SOCIEDAD_GENERAL' "
                    "WHERE activity.codigo_ciiu='I5610' AND activity.activo "
                    "AND structure.activo AND tax.activo"
                )
            )
        )
        .mappings()
        .one_or_none()
    )
    if refs is None or refs["cluster_predeterminado_id"] is None:
        raise RuntimeError("Faltan catálogos activos de actividad, estructura o contribuyente.")

    company_id = stable_id("company:cafe-sierra-norte")
    await session.execute(
        text(
            "INSERT INTO public.empresa "
            "(empresa_id,usuario_id,actividad_economica_id,cluster_id,estructura_societaria_id,"
            "tipo_contribuyente_id,ruc,razon_social,nombre_comercial,correo_empresarial,"
            "telefono_empresarial,direccion,ciudad,provincia,fecha_constitucion,giro_negocio,"
            "tamano_empresa,etapa_negocio,numero_empleados,lleva_contabilidad,declara_impuestos,"
            "objetivo_principal,meta_financiera,estado,agente_retencion) "
            "VALUES (:id,:user_id,:activity,:cluster,:structure,:tax,'1799999999001',"
            "'Café Sierra Norte Cía. Ltda.','Café Sierra Norte','contacto@cafesierranorte.demo',"
            "'+593 2 500 1000','Av. República y Amazonas','Quito','Pichincha',"
            "DATE '2019-05-14','Tostado y comercialización de café de especialidad',"
            "'PEQUENA','CRECIMIENTO',18,true,true,"
            "'Ordenar el crecimiento y mejorar la planificación financiera.',"
            "'Abrir un segundo punto de venta con flujo de caja sostenible.','ACTIVA',false)"
        ),
        {
            "id": company_id,
            "user_id": company_user_id,
            "activity": refs["actividad_economica_id"],
            "cluster": refs["cluster_predeterminado_id"],
            "structure": refs["estructura_societaria_id"],
            "tax": refs["tipo_contribuyente_id"],
        },
    )
    await session.execute(
        text(
            "INSERT INTO public.empresa_representante_legal "
            "(representante_legal_id,empresa_id,nombre,cedula) "
            "VALUES (:id,:company_id,'Camila Andrade','1712345678')"
        ),
        {"id": stable_id("legal-representative:cafe-sierra-norte"), "company_id": company_id},
    )
    return company_id


async def insert_collaborator(session: AsyncSession, collaborator_user_id: UUID) -> UUID:
    application_id = stable_id("application:colaborador-demo")
    collaborator_id = stable_id("collaborator:valeria-mendoza")
    weekdays = [1, 2, 3, 4, 5]
    await session.execute(
        text(
            "INSERT INTO public.postulacion_profesional "
            "(postulacion_id,nombres,apellidos,correo,telefono,pais,ciudad,area_especializacion,"
            "especialidad_principal,trabajo_actual,descripcion_profesional,modalidad_atencion,"
            "tarifa_referencial,dias_disponibles,hora_inicio_referencial,hora_fin_referencial,"
            "acepta_validacion,acepta_terminos,estado,created_at,reviewed_at) "
            "VALUES (:id,'Valeria','Mendoza','colaborador@safe.ec','+593 99 100 2002',"
            "'Ecuador','Quito','Finanzas y contabilidad','CONTABILIDAD',"
            "'Consultora financiera independiente',"
            "'Asesora a pequeñas empresas en organización contable, planificación financiera "
            "y control de gestión.',"
            "'AMBAS',45.00,:weekdays,TIME '09:00',TIME '17:00',true,true,'APROBADA',"
            "clock_timestamp()-interval '90 days',clock_timestamp()-interval '89 days')"
        ),
        {"id": application_id, "weekdays": weekdays},
    )
    await session.execute(
        text(
            "INSERT INTO public.colaborador "
            "(colaborador_id,usuario_id,postulacion_id,area_especializacion,"
            "profesion,trabajo_actual,"
            "cv_url,descripcion_profesional,modalidad_atencion,pais_atencion,ciudad_atencion,"
            "zona_horaria,tarifa_referencial,anios_experiencia,cv_visible,estado_disponibilidad,"
            "visible_marketplace,estado,approved_at) "
            "VALUES (:id,:user_id,:application_id,'Finanzas y contabilidad','Contadora pública',"
            "'Consultora financiera independiente','demo-local://sin-documento-privado',"
            "'Acompaño a pequeñas empresas con contabilidad clara, indicadores y decisiones "
            "de crecimiento.',"
            "'AMBAS','Ecuador','Quito','America/Guayaquil',45.00,8,false,'DISPONIBLE',"
            "true,'ACTIVO',"
            "clock_timestamp()-interval '89 days')"
        ),
        {"id": collaborator_id, "user_id": collaborator_user_id, "application_id": application_id},
    )

    specialties = (
        await session.execute(
            text(
                "SELECT especialidad_id,codigo FROM public.especialidad_profesional "
                "WHERE codigo IN ('CONTABILIDAD','FINANZAS') AND activo"
            )
        )
    ).all()
    if len(specialties) < 2:
        raise RuntimeError("Faltan las especialidades activas CONTABILIDAD y FINANZAS.")
    for specialty_id, code in specialties:
        await session.execute(
            text(
                "INSERT INTO public.colaborador_especialidad "
                "(colaborador_especialidad_id,colaborador_id,especialidad_id,es_principal,"
                "anios_experiencia,activo) VALUES (:id,:collaborator_id,:specialty_id,:primary,"
                "8,true)"
            ),
            {
                "id": stable_id(f"specialty:{code}"),
                "collaborator_id": collaborator_id,
                "specialty_id": specialty_id,
                "primary": code == "CONTABILIDAD",
            },
        )

    services = (
        ("diagnostico-financiero", "Diagnóstico financiero", 60, "75.00", "analytics"),
        ("acompanamiento-tributario", "Acompañamiento tributario", 90, "95.00", "tax"),
        ("orden-contable", "Ordenamiento contable mensual", 120, "140.00", "accounting"),
    )
    service_ids: list[UUID] = []
    for slug, name, duration, price, icon in services:
        service_id = stable_id(f"service:{slug}")
        service_ids.append(service_id)
        await session.execute(
            text(
                "INSERT INTO public.servicio_profesional "
                "(servicio_id,colaborador_id,nombre,descripcion,duracion_estimada_minutos,"
                "tarifa_referencial,moneda,modalidad,activo,icon_key) "
                "VALUES (:id,:collaborator_id,:name,:description,:duration,:price,"
                "'USD','VIRTUAL',true,:icon)"
            ),
            {
                "id": service_id,
                "collaborator_id": collaborator_id,
                "name": name,
                "description": f"Servicio de demostración para empresas pequeñas: {name.lower()}.",
                "duration": duration,
                "price": Decimal(price),
                "icon": icon,
            },
        )

    for weekday in weekdays:
        for start, end in ((time(9), time(12)), (time(13), time(17))):
            slot_id = stable_id(f"schedule:{weekday}:{start.isoformat()}:{end.isoformat()}")
            await session.execute(
                text(
                    "INSERT INTO public.horario_disponibilidad "
                    "(horario_id,colaborador_id,dia_semana,hora_inicio,hora_fin,modalidad,activo) "
                    "VALUES (:id,:collaborator_id,:weekday,:start,:end,'VIRTUAL',true)"
                ),
                {
                    "id": slot_id,
                    "collaborator_id": collaborator_id,
                    "weekday": weekday,
                    "start": start,
                    "end": end,
                },
            )
    return collaborator_id


async def insert_pending_application(session: AsyncSession) -> None:
    await session.execute(
        text(
            "INSERT INTO public.postulacion_profesional "
            "(postulacion_id,nombres,apellidos,correo,telefono,pais,ciudad,area_especializacion,"
            "especialidad_principal,trabajo_actual,descripcion_profesional,modalidad_atencion,"
            "tarifa_referencial,dias_disponibles,hora_inicio_referencial,hora_fin_referencial,"
            "acepta_validacion,acepta_terminos,estado) "
            "VALUES (:id,'Santiago','Paredes','postulante.demo@safe.ec','+593 99 200 3001',"
            "'Ecuador','Quito','Asesoría tributaria','CONTABILIDAD',"
            "'Asistente contable','Postulación de muestra pendiente de revisión administrativa.',"
            "'VIRTUAL',35.00,ARRAY[1,2,3,4,5]::smallint[],TIME '09:00',TIME '16:00',"
            "true,true,'PENDIENTE')"
        ),
        {"id": stable_id("application:pending-demo-review")},
    )


async def insert_legal_acceptances(
    session: AsyncSession,
    user_ids: dict[str, UUID],
    accounts: tuple[DemoAccount, ...] = DEMO_ACCOUNTS,
) -> None:
    documents = (
        await session.execute(
            text(
                "SELECT documento_legal_id,version FROM public.documento_legal "
                "WHERE estado='PUBLICADO' AND tipo IN ('TERMINOS','PRIVACIDAD')"
            )
        )
    ).all()
    if len(documents) < 2:
        raise RuntimeError("No se encontraron términos y política de privacidad publicados.")
    for account in accounts:
        for document_id, version in documents:
            await session.execute(
                text(
                    "INSERT INTO public.aceptacion_legal "
                    "(aceptacion_legal_id,usuario_id,documento_legal_id,direccion_ip,user_agent) "
                    "VALUES (:id,:user_id,:document_id,'127.0.0.1','SAFE demo seeder')"
                ),
                {
                    "id": stable_id(f"legal:{account.email}:{document_id}:{version}"),
                    "user_id": user_ids[account.email],
                    "document_id": document_id,
                },
            )


async def insert_billing(session: AsyncSession, company_user_id: UUID) -> UUID:
    plan_id = await scalar(
        session, "SELECT plan_id FROM public.plan WHERE codigo='CRECIMIENTO' AND activo"
    )
    if plan_id is None:
        raise RuntimeError("No existe el plan activo CRECIMIENTO.")
    today = date.today()
    method_id = stable_id("payment-method:company-demo-visa")
    subscription_id = stable_id("subscription:company-demo-growth")
    payment_id = stable_id("payment:company-demo-subscription")
    await session.execute(
        text(
            "INSERT INTO public.metodo_pago "
            "(metodo_pago_id,usuario_id,proveedor,token_proveedor,tipo,marca,ultimos_cuatro,"
            "mes_expiracion,anio_expiracion,es_predeterminado,estado) "
            "VALUES (:id,:user_id,'SAFE_MOCK','SAFE_MOCK-DEMO-NO-CARGA-4242','TARJETA','VISA',"
            "'4242',12,:year,true,'ACTIVO')"
        ),
        {"id": method_id, "user_id": company_user_id, "year": today.year + 2},
    )
    await session.execute(
        text(
            "INSERT INTO public.suscripcion "
            "(suscripcion_id,usuario_id,plan_id,metodo_pago_id,estado,fecha_inicio,"
            "proxima_renovacion,renovacion_automatica) "
            "VALUES (:id,:user_id,:plan_id,:method_id,'ACTIVA',:started,:renewal,true)"
        ),
        {
            "id": subscription_id,
            "user_id": company_user_id,
            "plan_id": plan_id,
            "method_id": method_id,
            "started": today - timedelta(days=21),
            "renewal": today + timedelta(days=9),
        },
    )
    await session.execute(
        text(
            "INSERT INTO public.pago "
            "(pago_id,suscripcion_id,tipo_pago,monto,moneda,proveedor,referencia_transaccion,"
            "estado,fecha_intento,fecha_confirmacion,numero_factura,mensaje_proveedor,plan_id,"
            "metodo_pago_id) "
            "VALUES (:id,:subscription_id,'SUSCRIPCION',59.00,'USD','SAFE_MOCK',"
            "'DEMO-SUBSCRIPTION-2026-001','APROBADO',clock_timestamp(),clock_timestamp(),"
            "'DEMO-001','Pago simulado local; no se realizó ningún cargo.',:plan_id,:method_id)"
        ),
        {
            "id": payment_id,
            "subscription_id": subscription_id,
            "plan_id": plan_id,
            "method_id": method_id,
        },
    )
    return method_id


async def seed_financial_periods(
    session: AsyncSession,
    company_user_id: UUID,
    company_id: UUID,
    periods: list[tuple[date, int]],
    *,
    draft: bool = False,
) -> None:
    """Save (and close, unless draft) demo months; index 1 is the first of the last six."""
    cluster_id = await scalar(
        session,
        "SELECT cluster_id FROM public.empresa WHERE empresa_id=:id",
        {"id": company_id},
    )
    concepts = (
        (
            await session.execute(
                text(
                    "SELECT concept.codigo,concept.tipo_dato::text AS tipo_dato "
                    "FROM public.concepto_financiero concept "
                    "LEFT JOIN public.cluster_concepto_financiero cluster_concept "
                    "ON cluster_concept.concepto_financiero_id=concept.concepto_financiero_id "
                    "AND cluster_concept.cluster_id=:cluster_id "
                    "WHERE concept.activo AND (concept.es_universal OR "
                    "cluster_concept.cluster_concepto_id IS NOT NULL)"
                ),
                {"cluster_id": cluster_id},
            )
        )
        .mappings()
        .all()
    )
    values: dict[str, str] = {
        str(row["codigo"]): "15" if row["codigo"] == "NUMERO_EMPLEADOS_PERIODO" else "0"
        for row in concepts
        if row["tipo_dato"] in {"NUMERICO", "ENTERO"}
    }

    for period, month_index in periods:
        # Slower growth in the older months keeps two believable years of history.
        index = Decimal(month_index) if month_index > 0 else Decimal(month_index) / 4
        december = period.month == 12
        current_values = dict(values)
        fixed = {
            "EFECTIVO": str(12000 + index * 400),
            "CUENTAS_COBRAR": str(8000 + index * 150),
            "INVENTARIOS": "4000",
            "OTROS_ACTIVOS_CORRIENTES": "1000",
            "ACTIVO_FIJO_NETO": "15000",
            "OTROS_ACTIVOS_NO_CORRIENTES": "1000",
            "CUENTAS_PAGAR": str(6000 + index * 100),
            "DEUDA_CORTO_PLAZO": "2000",
            "OTROS_PASIVOS_CORRIENTES": "500",
            "DEUDA_LARGO_PLAZO": "8000",
            "OTROS_PASIVOS_NO_CORRIENTES": "500",
            "CAPITAL_SOCIAL": "15000",
            "INGRESOS_OPERACIONALES": str(45000 + index * 1200 + (6000 if december else 0)),
            "OTROS_INGRESOS": "500",
            "COSTO_VENTAS": str(20000 + index * 500 + (2500 if december else 0)),
            "GASTOS_ADMINISTRACION": "8000",
            "GASTOS_VENTAS": "4000",
            "OTROS_GASTOS_OPERACIONALES": "500",
            "GASTOS_FINANCIEROS": "700",
            "IMPUESTO_RENTA": "1000",
            "FLUJO_OPERACION": str(9000 + index * 400),
            "FLUJO_INVERSION": "1500",
            "FLUJO_FINANCIAMIENTO": "1000",
            "COMPRAS_PERIODO": str(18000 + index * 300),
            "CAPEX": "1200",
            "DEPRECIACION": "600",
            "COSTO_LABORAL": str(9000 + index * 200),
            "GASTO_ID": "3500",
            "UNIDADES_VENDIDAS": str(int(1200 + index * 25)),
        }
        total_assets = 41000 + index * 550
        total_liabilities = 17000 + index * 100
        fixed.update(
            {
                "RESULTADOS_ACUMULADOS": str(total_assets - total_liabilities - 15000),
                "NUMERO_EMPLEADOS_PERIODO": "18",
            }
        )
        current_values.update(fixed)
        saved = await save_financial_draft(
            session,
            company_user_id,
            company_id,
            period,
            current_values,
            "Borrador de demostración; no representa estados financieros reales."
            if draft
            else None,
        )
        if not draft:
            await confirm_financial_record(
                session, company_user_id, company_id, UUID(str(saved["id"]))
            )


async def seed_financial_records(
    session: AsyncSession, company_user_id: UUID, company_id: UUID
) -> None:
    # 25 closed months allow the month, year-to-date and 12-month views to be compared with
    # the previous year; the current month remains an editable draft.
    closed = [(month_start(offset), offset + 7) for offset in range(-25, 0)]
    await seed_financial_periods(session, company_user_id, company_id, closed)
    await seed_financial_periods(
        session, company_user_id, company_id, [(month_start(0), 6)], draft=True
    )


async def seed_simulation(session: AsyncSession, company_user_id: UUID, company_id: UUID) -> None:
    scenario = (
        await session.execute(
            text(
                "SELECT escenario_id FROM public.escenario_simulacion WHERE codigo='AUMENTO_VENTAS'"
            )
        )
    ).scalar_one_or_none()
    if scenario is None:
        raise RuntimeError("No se encontró el escenario publicado AUMENTO_VENTAS.")
    variables = (
        await session.execute(
            text(
                "SELECT codigo,obligatoria FROM public.variable_escenario "
                "WHERE escenario_id=:id AND activo"
            ),
            {"id": scenario},
        )
    ).all()
    example_values = {
        "ingresosMensualesBase": Decimal("42000"),
        "incrementoPct": Decimal("15"),
        "mesesSimular": Decimal("12"),
        "inversionInicial": Decimal("1200"),
        "gastoOperativoAdicional": Decimal("800"),
        "pctCostoVariable": Decimal("40"),
    }
    inputs = {
        code: example_values.get(code, Decimal("1")) for code, required in variables if required
    }
    await create_simulation(session, company_user_id, company_id, scenario, inputs)


async def seed_obligations(session: AsyncSession, company_id: UUID) -> None:
    obligation_ids = dict(
        (
            await session.execute(
                text(
                    "SELECT codigo,obligacion_id FROM public.obligacion "
                    "WHERE codigo IN ('IVA_MENSUAL','RET_FUENTE_MENSUAL','IR_SOCIEDADES') "
                    "AND activo"
                )
            )
        ).all()
    )
    if len(obligation_ids) < 3:
        raise RuntimeError("Faltan obligaciones activas de IVA, retenciones o renta.")
    today = date.today()
    rows = (
        ("iva-proximo", "IVA_MENSUAL", 8, "PROXIMA", Decimal("4200.00"), Decimal("420.00")),
        (
            "retencion-pendiente",
            "RET_FUENTE_MENSUAL",
            18,
            "PENDIENTE",
            Decimal("1800.00"),
            Decimal("135.00"),
        ),
        ("iva-vencido", "IVA_MENSUAL", -5, "VENCIDA", Decimal("3900.00"), Decimal("390.00")),
        ("renta-cumplida", "IR_SOCIEDADES", -22, "CUMPLIDA", Decimal("0.00"), Decimal("0.00")),
    )
    for slug, code, days_until_due, state, base, amount in rows:
        due = today + timedelta(days=days_until_due)
        annual = code == "IR_SOCIEDADES"
        # El periodo declarado y su cierre son obligatorios desde SAFE-13/14. Un mes se declara
        # el mes siguiente; el IVA vencido corresponde al ciclo anterior al del IVA próximo, así
        # no comparten el mismo periodo activo.
        months_back = 2 if slug == "iva-vencido" else 1
        month_index = due.year * 12 + due.month - 1 - months_back
        period = (
            date(due.year - 1, 1, 1) if annual else date(month_index // 12, month_index % 12 + 1, 1)
        )
        period_end = (
            date(due.year - 1, 12, 31)
            if annual
            else (period.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
        )
        completed = (
            datetime.combine(today - timedelta(days=20), time(12), tzinfo=UTC)
            if state == "CUMPLIDA"
            else None
        )
        await session.execute(
            text(
                "INSERT INTO public.obligacion_empresa "
                "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,"
                "periodicidad_aplicada,fecha_limite,base_calculo,"
                "monto_estimado,estado,recordatorio_activo,antelacion_dias,"
                "fecha_cumplimiento,notas) "
                "VALUES (:id,:company_id,:obligation_id,:period,:period_end,:periodicity,:due,"
                ":base,:amount,:state,true,5,"
                ":completed,'Registro de demostración: no constituye una fecha ni cálculo "
                "oficial del SRI.')"
            ),
            {
                "id": stable_id(f"obligation:{slug}"),
                "company_id": company_id,
                "obligation_id": obligation_ids[code],
                "period": period,
                "period_end": period_end,
                "periodicity": "ANUAL" if annual else "MENSUAL",
                "due": due,
                "base": base,
                "amount": amount,
                "state": state,
                "completed": completed,
            },
        )


async def seed_marketplace(
    session: AsyncSession,
    company_id: UUID,
    company_user_id: UUID,
    collaborator_id: UUID,
    method_id: UUID,
) -> None:
    service_ids = dict(
        (
            await session.execute(
                text(
                    "SELECT nombre,servicio_id FROM public.servicio_profesional "
                    "WHERE colaborador_id=:collaborator_id AND activo ORDER BY nombre"
                ),
                {"collaborator_id": collaborator_id},
            )
        ).all()
    )
    service_id = next((value for name, value in service_ids.items() if "Diagnóstico" in name), None)
    if service_id is None:
        raise RuntimeError("No se encontró el servicio de diagnóstico del demo.")

    now = datetime.now(UTC)
    local_zone = ZoneInfo("America/Guayaquil")
    local_today = now.astimezone(local_zone).date()
    requests = [
        ("request-pending", "ENVIADA", local_today + timedelta(days=8), time(10), 75, None, None),
        (
            "request-upcoming",
            "CONTACTO_LIBERADO",
            local_today + timedelta(days=2),
            time(14),
            75,
            now,
            now - timedelta(days=1),
        ),
        (
            "request-complete-1",
            "FINALIZADA",
            local_today - timedelta(days=9),
            time(10),
            75,
            now - timedelta(days=9),
            now - timedelta(days=20),
        ),
        (
            "request-complete-2",
            "FINALIZADA",
            local_today - timedelta(days=18),
            time(14),
            75,
            now - timedelta(days=18),
            now - timedelta(days=30),
        ),
        (
            "request-complete-3",
            "FINALIZADA",
            local_today - timedelta(days=35),
            time(10),
            75,
            now - timedelta(days=35),
            now - timedelta(days=48),
        ),
    ]
    for index, (
        slug,
        state,
        preferred_date,
        preferred_time,
        amount,
        released_at,
        created_at,
    ) in enumerate(requests):
        request_id = stable_id(f"marketplace:{slug}")
        duration = timedelta(hours=1)
        local_start = datetime.combine(preferred_date, preferred_time, tzinfo=local_zone)
        slot_start = local_start.astimezone(UTC)
        slot_end = (local_start + duration).astimezone(UTC)
        created = created_at or now - timedelta(days=1)
        idempotency_key = f"demo-{slug}"
        request_hash = hashlib.sha256(f"{company_id}:{collaborator_id}:{slug}".encode()).hexdigest()
        await session.execute(
            text(
                "INSERT INTO public.solicitud_contacto "
                "(solicitud_contacto_id,empresa_id,colaborador_id,servicio_id,metodo_pago_id,"
                "fecha_preferida,hora_preferida,descripcion,estado,fecha_respuesta,"
                "contacto_liberado_at,created_at,updated_at,fecha_slot_inicio,fecha_slot_fin,"
                "monto_cotizado,clave_idempotencia,hash_solicitud) "
                "VALUES (:id,:company_id,:collaborator_id,:service_id,:method_id,:preferred_date,"
                ":preferred_time,:description,:state,:answered,:released,:created,:created,:slot_start,"
                ":slot_end,:amount,:key,:hash)"
            ),
            {
                "id": request_id,
                "company_id": company_id,
                "collaborator_id": collaborator_id,
                "service_id": service_id,
                "method_id": method_id if state != "ENVIADA" else None,
                "preferred_date": preferred_date,
                "preferred_time": preferred_time,
                "description": (
                    "Consulta de demostración sobre orden financiero y planificación del negocio."
                ),
                "state": state,
                "answered": released_at,
                "released": released_at,
                "created": created,
                "slot_start": slot_start,
                "slot_end": slot_end,
                "amount": Decimal(str(amount)),
                "key": idempotency_key,
                "hash": request_hash,
            },
        )
        if state == "ENVIADA":
            continue

        cita_id = stable_id(f"appointment:{slug}")
        appointment_state = "CONFIRMADA" if state == "CONTACTO_LIBERADO" else "COMPLETADA"
        await session.execute(
            text(
                "INSERT INTO public.cita "
                "(cita_id,solicitud_contacto_id,colaborador_id,fecha_inicio,"
                "fecha_fin,modalidad,estado) "
                "VALUES (:id,:request_id,:collaborator_id,:start,:end,'VIRTUAL',:state)"
            ),
            {
                "id": cita_id,
                "request_id": request_id,
                "collaborator_id": collaborator_id,
                "start": slot_start,
                "end": slot_end,
                "state": appointment_state,
            },
        )
        if state == "CONTACTO_LIBERADO":
            await session.execute(
                text(
                    "INSERT INTO public.pago "
                    "(pago_id,solicitud_contacto_id,tipo_pago,monto,moneda,proveedor,"
                    "referencia_transaccion,estado,fecha_intento,fecha_confirmacion,numero_factura,"
                    "mensaje_proveedor,metodo_pago_id,comision_porcentaje,"
                    "comision,neto_profesional) "
                    "VALUES (:id,:request_id,'CONTACTO_PROFESIONAL',75.00,'USD','SAFE_MOCK',"
                    ":reference,'APROBADO',:attempted,:confirmed,:invoice,"
                    "'Pago simulado local; no se realizó ningún cargo.',"
                    ":method_id,10.00,7.50,67.50)"
                ),
                {
                    "id": stable_id(f"payment:{slug}"),
                    "request_id": request_id,
                    "reference": f"DEMO-MARKETPLACE-{index:03d}",
                    "attempted": created,
                    "confirmed": created,
                    "invoice": f"DEMO-MKT-{index:03d}",
                    "method_id": method_id,
                },
            )
        if state == "FINALIZADA":
            rating = 4 if slug.endswith("3") else 5
            await session.execute(
                text(
                    "INSERT INTO public.resena_colaborador "
                    "(resena_id,solicitud_contacto_id,calificacion,comentario,estado,created_at) "
                    "VALUES (:id,:request_id,:rating,:comment,'PUBLICADA',:created)"
                ),
                {
                    "id": stable_id(f"review:{slug}"),
                    "request_id": request_id,
                    "rating": rating,
                    "comment": (
                        "Nos ayudó a entender los números del negocio y dejó próximos pasos claros."
                        if rating == 5
                        else "Atención cordial y recomendaciones prácticas para el equipo."
                    ),
                    "created": slot_end + timedelta(hours=2),
                },
            )
            await session.execute(
                text(
                    "INSERT INTO public.pago "
                    "(pago_id,solicitud_contacto_id,tipo_pago,monto,moneda,proveedor,"
                    "referencia_transaccion,estado,fecha_intento,fecha_confirmacion,numero_factura,"
                    "mensaje_proveedor,metodo_pago_id,comision_porcentaje,"
                    "comision,neto_profesional) "
                    "VALUES (:id,:request_id,'CONTACTO_PROFESIONAL',75.00,'USD','SAFE_MOCK',"
                    ":reference,'APROBADO',:attempted,:confirmed,:invoice,"
                    "'Pago simulado local; no se realizó ningún cargo.',"
                    ":method_id,10.00,7.50,67.50)"
                ),
                {
                    "id": stable_id(f"payment:{slug}"),
                    "request_id": request_id,
                    "reference": f"DEMO-MARKETPLACE-{index:03d}",
                    "attempted": created,
                    "confirmed": created,
                    "invoice": f"DEMO-MKT-{index:03d}",
                    "method_id": method_id,
                },
            )


async def seed_notifications_and_preferences(
    session: AsyncSession,
    company_id: UUID,
    company_user_id: UUID,
    collaborator_id: UUID,
    collaborator_user_id: UUID,
) -> None:
    company_notifications = (
        (
            "obligation-reminder",
            "Obligación próxima",
            "Revisa el calendario demo y confirma las fechas aplicables con tu asesor.",
        ),
        (
            "appointment-confirmed",
            "Cita confirmada",
            "Tienes una sesión virtual confirmada con Valeria Mendoza.",
        ),
        (
            "marketplace-review",
            "Servicio finalizado",
            "Puedes consultar las reseñas de tus sesiones anteriores.",
        ),
    )
    for slug, title, message in company_notifications:
        await session.execute(
            text(
                "INSERT INTO public.notificacion_empresa "
                "(notificacion_empresa_id,empresa_id,tipo,titulo,mensaje,prioridad,"
                "canal,estado_envio,"
                "leida,enlace_destino,sent_at,destinatario_usuario_id,dedupe_key) "
                "VALUES (:id,:company_id,:type,:title,:message,'NORMAL','INTERNO','ENVIADA',false,"
                ":link,clock_timestamp(),:user_id,:key)"
            ),
            {
                "id": stable_id(f"notification:company:{slug}"),
                "company_id": company_id,
                "type": "DEMO",
                "title": title,
                "message": message,
                "link": "/app/notificaciones",
                "user_id": company_user_id,
                "key": f"demo-company-{slug}",
            },
        )
    # Cada aviso usa una categoría real de la bandeja: una categoría desconocida hacía fallar
    # la lectura completa con 500 (la migración 0057 ahora lo impide en la base).
    collaborator_notifications = (
        (
            "new-request",
            "NEW_REQUEST",
            "Nueva solicitud de servicio",
            "Café Sierra Norte solicita un diagnóstico financiero.",
            "/app/solicitudes",
        ),
        (
            "appointment",
            "APPOINTMENT_REMINDER",
            "Sesión confirmada",
            "Tienes una sesión virtual agendada con Café Sierra Norte.",
            "/app/solicitudes",
        ),
        (
            "review",
            "NEW_REVIEW",
            "Nueva reseña",
            "Una empresa publicó una reseña sobre un servicio completado.",
            "/app/perfil/resenas",
        ),
    )
    for slug, category, title, message, link in collaborator_notifications:
        await session.execute(
            text(
                "INSERT INTO public.notificacion_colaborador "
                "(notificacion_colaborador_id,colaborador_id,tipo,titulo,mensaje,prioridad,canal,"
                "estado_envio,leida,enlace_destino,sent_at) "
                "VALUES (:id,:collaborator_id,:type,:title,:message,'NORMAL',"
                "'INTERNO','ENVIADO',false,"
                ":link,clock_timestamp())"
            ),
            {
                "id": stable_id(f"notification:collaborator:{slug}"),
                "collaborator_id": collaborator_id,
                "type": category,
                "title": title,
                "message": message,
                "link": link,
            },
        )

    await session.execute(
        text(
            "INSERT INTO public.preferencia_usuario "
            "(preferencia_id,usuario_id,notificaciones_internas,notificaciones_correo,"
            "recordatorios_tributarios,notificaciones_contacto,notificaciones_suscripcion,"
            "frecuencia_resumen,modo_guiado) "
            "VALUES (:id,:user_id,true,true,true,true,true,'SEMANAL',true)"
        ),
        {"id": stable_id("preferences:company"), "user_id": company_user_id},
    )
    notification_categories = (
        "NEW_REQUEST",
        "APPOINTMENT_REMINDER",
        "CANCELLATION_RESCHEDULE",
        "NEW_REVIEW",
        "PRODUCT_UPDATES",
    )
    for category in notification_categories:
        await session.execute(
            text(
                "INSERT INTO public.preferencia_notificacion_colaborador "
                "(preferencia_id,colaborador_id,categoria,correo_activo,frecuencia) "
                "VALUES (:id,:collaborator_id,:category,true,'INMEDIATA')"
            ),
            {
                "id": stable_id(f"preferences:collaborator:{category}"),
                "collaborator_id": collaborator_id,
                "category": category,
            },
        )


async def seed_admin_workspace(session: AsyncSession, admin_user_id: UUID) -> None:
    # Draft-only records keep the normative workspace populated without
    # inventing legal formulas, rates, or an official source.
    norm_id = stable_id("normative:demo-draft")
    await session.execute(
        text(
            "INSERT INTO public.norma_legal "
            "(norma_legal_id,nombre,tipo,institucion,numero,estado,created_by,updated_by) "
            "VALUES (:id,'Ficha de demostración sin vigencia','DEMO','SAFE — entorno local',"
            "'DEMO-LOCAL-001','BORRADOR',:admin,:admin)"
        ),
        {"id": norm_id, "admin": admin_user_id},
    )
    await session.execute(
        text(
            "INSERT INTO public.parametro_normativo "
            "(parametro_normativo_id,norma_legal_id,codigo,nombre,categoria,descripcion,tipo_valor,"
            "valor,unidad,fuente,activo,created_by,updated_by) "
            "VALUES (:id,:norm_id,'DEMO_PARAMETRO','Parámetro de ejemplo','TRIBUTARIO',"
            "'Dato ilustrativo sin fuente ni vigencia legal.','TEXTO',CAST(:value AS jsonb),NULL,"
            "'Dato local de demostración; no aplicar en cálculos.',false,:admin,:admin)"
        ),
        {
            "id": stable_id("normative:demo-parameter"),
            "norm_id": norm_id,
            "value": json.dumps({"ejemplo": "sin valor normativo"}, ensure_ascii=False),
            "admin": admin_user_id,
        },
    )
    obligation_id = await scalar(
        session,
        "SELECT obligacion_id FROM public.obligacion WHERE codigo='IVA_MENSUAL' AND activo",
    )
    await session.execute(
        text(
            "INSERT INTO public.regla_obligacion "
            "(regla_obligacion_id,obligacion_id,norma_legal_id,nombre,descripcion,"
            "noveno_digito_desde,noveno_digito_hasta,"
            "formula_fecha,formula_fecha_validada,formula_monto,formula_monto_validada,"
            "prioridad,vigente_desde,estado_publicacion,revision_aprobada,revisada_por,"
            "revisada_en,publicada_por,publicada_en,motivo_publicacion,activo,"
            "created_by,updated_by) "
            "VALUES (:id,:obligation_id,:norm_id,'Regla de demostración (no oficial)',"
            "'Regla local para probar el calendario por noveno dígito. "
            "No reemplaza el calendario oficial del SRI.',"
            "0,9,'FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)',true,NULL,false,"
            "0,'2026-01-01','PUBLICADA',true,:admin,now(),:admin,now(),"
            "'Publicación local de demostración; no es una regla oficial.',true,:admin,:admin)"
        ),
        {
            "id": stable_id("normative:demo-rule"),
            "obligation_id": obligation_id,
            "norm_id": norm_id,
            "admin": admin_user_id,
        },
    )
    for key, code, name, value in (
        (
            "normative:demo-due-days",
            "DIA_VENCIMIENTO_RUC",
            "Día de vencimiento por noveno dígito (demostración)",
            {str(digit): 28 if digit == 0 else 8 + 2 * digit for digit in range(10)},
        ),
        (
            "normative:demo-holidays",
            "CALENDARIO_FERIADOS_EC",
            "Calendario de feriados (demostración)",
            demo_holiday_calendar(),
        ),
    ):
        await session.execute(
            text(
                "INSERT INTO public.parametro_normativo "
                "(parametro_normativo_id,norma_legal_id,codigo,nombre,categoria,descripcion,"
                "tipo_valor,valor,fuente,vigente_desde,vigente_hasta,activo,"
                "created_by,updated_by) "
                "VALUES (:id,:norm_id,:code,:name,'TRIBUTARIO',"
                "'Dato local de demostración; verifica el calendario oficial del SRI.',"
                "'TABLA',CAST(:value AS jsonb),"
                "'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
                "'2026-01-01','2027-12-31',true,:admin,:admin)"
            ),
            {
                "id": stable_id(key),
                "norm_id": norm_id,
                "code": code,
                "name": name,
                "value": json.dumps(value, ensure_ascii=False),
                "admin": admin_user_id,
            },
        )

    await session.execute(
        text(
            "INSERT INTO public.incidencia "
            "(incidencia_id,codigo,codigo_error,titulo,descripcion,modulo,estado) "
            "VALUES (:id,'DEMO-LOCAL-001','DEMO_ONLY','Incidencia de muestra',"
            "'Registro ilustrativo para revisar el flujo administrativo. "
            "No corresponde a un error real.',"
            "'DEMO','ABIERTA')"
        ),
        {"id": stable_id("admin:demo-incident")},
    )
    await session.execute(
        text(
            "INSERT INTO public.log_sistema "
            "(usuario_id,correo_usuario,direccion_ip,accion,modulo) "
            "VALUES (:admin,'admin@safe.ec','127.0.0.1','CREAR_DATOS_DEMO','ADMIN')"
        ),
        {"admin": admin_user_id},
    )
    await session.execute(
        text(
            "INSERT INTO public.auditoria_cambio "
            "(usuario_id,tabla_afectada,registro_id,accion,valores_nuevos) "
            "VALUES (:admin,'usuario',:record_id,'INSERT',CAST(:values AS jsonb))"
        ),
        {
            "admin": admin_user_id,
            "record_id": admin_user_id,
            "values": json.dumps(
                {"correo": "admin@safe.ec", "origen": "seeder_demo", "mfa_habilitado": True}
            ),
        },
    )


async def seed(session: AsyncSession, settings: Settings) -> str:
    user_ids, admin_secret = await insert_accounts(session, settings)
    company_id = await insert_company(session, user_ids["empresa@safe.ec"])
    collaborator_id = await insert_collaborator(session, user_ids["colaborador@safe.ec"])
    await insert_pending_application(session)
    await insert_legal_acceptances(session, user_ids)
    payment_method_id = await insert_billing(session, user_ids["empresa@safe.ec"])
    await seed_financial_records(session, user_ids["empresa@safe.ec"], company_id)
    await seed_simulation(session, user_ids["empresa@safe.ec"], company_id)
    await seed_obligations(session, company_id)
    await seed_marketplace(
        session,
        company_id,
        user_ids["empresa@safe.ec"],
        collaborator_id,
        payment_method_id,
    )
    await seed_notifications_and_preferences(
        session,
        company_id,
        user_ids["empresa@safe.ec"],
        collaborator_id,
        user_ids["colaborador@safe.ec"],
    )
    await seed_admin_workspace(session, user_ids["admin@safe.ec"])
    return admin_secret


async def run_seed(target: str, reset_runtime: bool) -> str | None:
    settings = Settings()
    validate_connection_overrides()
    raw_url = settings.database_url if target == "dev" else settings.test_database_url
    if raw_url is None:
        raise SystemExit(
            "Configura SAFE_DATABASE_URL para --target dev o "
            "SAFE_TEST_DATABASE_URL para --target test."
        )
    url = make_url(raw_url)
    validate_seed_target(
        target, url.database or "", settings.environment, url.host, query_params=url.query
    )
    if reset_runtime and target != "dev":
        raise SystemExit("--reset-runtime solo se permite sobre safe_dev.")

    engine = create_async_engine(to_async_url(raw_url), pool_pre_ping=True)
    admin_secret: str | None = None
    try:
        async with AsyncSession(engine, expire_on_commit=False) as session, session.begin():
            actual_database = await scalar(session, "SELECT current_database()")
            validate_seed_target(
                target,
                str(actual_database),
                settings.environment,
                url.host,
                query_params=url.query,
            )
            existing = await demo_account_ids(session)
            expected = {account.email for account in DEMO_ACCOUNTS}
            if reset_runtime:
                await reset_runtime_data(session)
                existing = {}
            elif set(existing) == expected:
                print(
                    "Las cuentas demo ya existen; no se modificó ninguna fila. "
                    "Usa --reset-runtime para regenerarlas."
                )
                return None

            if existing:
                missing_accounts = tuple(
                    account for account in DEMO_ACCOUNTS if account.email not in existing
                )
                user_ids, admin_secret = await insert_accounts(session, settings)
                await insert_legal_acceptances(session, user_ids, missing_accounts)
                print(
                    "Cuentas demo faltantes creadas sin modificar las existentes: "
                    + ", ".join(account.email for account in missing_accounts)
                )
            else:
                admin_secret = await seed(session, settings)
            counts = await table_row_counts(
                session,
                (
                    "usuario",
                    "empresa",
                    "postulacion_profesional",
                    "colaborador",
                    "registro_financiero",
                    "resultado_indicador",
                    "obligacion_empresa",
                    "simulacion",
                    "solicitud_contacto",
                    "cita",
                    "resena_colaborador",
                    "suscripcion",
                    "pago",
                    "notificacion_empresa",
                    "notificacion_colaborador",
                ),
            )
            print(f"Datos creados en {actual_database}: {counts}")
    finally:
        await engine.dispose()
    return admin_secret


def main() -> None:
    parser = argparse.ArgumentParser(description="Puebla cuentas demo locales de SAFE.")
    parser.add_argument("--target", choices=("dev", "test"), default="dev")
    parser.add_argument(
        "--reset-runtime",
        action="store_true",
        help=(
            "Solo safe_dev: borra los datos de operación, conserva catálogos y "
            "vuelve a crear las cuentas demo."
        ),
    )
    args = parser.parse_args()
    admin_secret = asyncio.run(run_seed(args.target, args.reset_runtime))
    if admin_secret:
        label = quote("SAFE Admin Demo <admin@safe.ec>")
        uri = (
            f"otpauth://totp/{label}?secret={admin_secret}&issuer=SAFE%20Demo&"
            "algorithm=SHA1&digits=6&period=30"
        )
        print("Admin MFA URI (agrega esta cuenta a una app autenticadora):")
        print(uri)
    print("El método de pago es SAFE_MOCK y no realiza cargos reales.")
    print("Los datos financieros, obligaciones y normas de ejemplo son ficticios.")


if __name__ == "__main__":
    main()
