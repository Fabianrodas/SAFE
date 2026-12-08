"""Run real collaborator browser tests with isolated local fixtures and cleanup.

From backend: python -m tests.e2e.run_collaborator_browser [--all] [--dev] [--settings-only]
By default it builds and tests the production preview, as CI does; --dev uses the Vite dev server,
where React StrictMode doubles reads and one-shot mocked failures hit the discarded request.
Requires migrated safe_dev/local or safe_test/test and installed frontend/Chrome dependencies.
Never prints passwords, activation links or the database URL.
"""

import argparse
import asyncio
import hashlib
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from datetime import UTC, date, datetime, timedelta
from datetime import time as wall_time
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.request import urlopen
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Settings
from app.core.ruc import validate_ruc_format
from app.modules.admin.integrity import run_integrity_audit, summarize
from app.modules.identity.totp import new_secret
from app.modules.notifications.service import ecuador_today, process_reminders
from app.modules.professional_applications.files import LocalPrivateObjectStorage
from app.modules.professional_applications.lifecycle import review_professional_application
from tests.conftest import api_client
from tests.disposable import require_disposable_name
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_admin_authorization import MFA_KEY
from tests.integration.api.test_auth_sessions import VALID_CREDENTIAL, cleanup_user, create_user
from tests.integration.api.test_collaborator_activation import (
    _cleanup as cleanup_activation,
)
from tests.integration.api.test_collaborator_activation import _create_actor, _create_application
from tests.integration.api.test_collaborator_profile import _PASSWORD, _cleanup, _create_identity
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import (
    _active_close_values,
    _cleanup_confirmed,
    _confirm,
    _save_draft,
)
from tests.integration.api.test_financial_drafts import _register_company

_ADMIN_BROWSER_PASSWORD = "Test-Password-639!"  # noqa: S105 - disposable local browser actor only
_APPLICATION_REVIEW_PDF = b"%PDF-1.7\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n"


def validate_browser_fixture_target(database: str, environment: str, host: str | None) -> None:
    require_disposable_name(database)
    loopback_hosts = {"127.0.0.1", "localhost", "::1"}
    if environment != "local" or (host is not None and host.lower() not in loopback_hosts):
        raise RuntimeError("Browser fixtures require a local environment on loopback.")
    if any(os.environ.get(name) for name in ("PGHOST", "PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE")):
        raise RuntimeError("Browser fixtures reject PostgreSQL host overrides.")


async def _delete_company_simulations(session, company_id: UUID) -> None:
    """Las simulaciones son inmutables (triggers): la empresa desechable no se borraría."""
    tables = ("entrada_simulacion", "resultado_simulacion", "simulacion")
    for table in tables:
        await session.execute(text(f"ALTER TABLE public.{table} DISABLE TRIGGER USER"))
    try:
        ids = list(
            (
                await session.execute(
                    text("SELECT simulacion_id FROM public.simulacion WHERE empresa_id=:id"),
                    {"id": company_id},
                )
            )
            .scalars()
            .all()
        )
        for table in tables:
            await session.execute(
                text(f"DELETE FROM public.{table} WHERE simulacion_id=ANY(:ids)"),  # noqa: S608
                {"ids": ids},
            )
    finally:
        for table in tables:
            await session.execute(text(f"ALTER TABLE public.{table} ENABLE TRIGGER USER"))
    await session.commit()


async def _unique_company_registration_ruc(session) -> str:
    """Return a valid synthetic company RUC not already assigned in safe_dev."""
    weights = (4, 3, 2, 7, 6, 5, 4, 3, 2)
    for _ in range(100):
        prefix = f"179{uuid4().int % 1_000_000:06d}"
        remainder = (
            sum(int(digit) * weight for digit, weight in zip(prefix, weights, strict=True)) % 11
        )
        raw_check_digit = 11 - remainder
        check_digit = (
            0 if raw_check_digit == 11 else 1 if raw_check_digit == 10 else raw_check_digit
        )
        ruc = f"{prefix}{check_digit}001"
        if not validate_ruc_format(ruc).is_valid:
            continue
        already_assigned = await session.scalar(
            text("SELECT EXISTS (SELECT 1 FROM public.empresa WHERE ruc=:ruc)"),
            {"ruc": ruc},
        )
        if not already_assigned:
            return ruc
    raise RuntimeError("Could not provision a unique synthetic company RUC for browser QA.")


def plan_browser_commands(
    npm: str,
    *,
    all_tests: bool,
    production: bool,
    dashboard_only: bool = False,
    settings_only: bool = False,
    specs: list[str] | None = None,
) -> list[list[str]]:
    test_command = [npm, "run", "test:e2e"]
    build_command = [npm, "run", "build:ci"]
    if specs:
        invalid = [
            spec for spec in specs if not re.fullmatch(r"e2e/[A-Za-z0-9_.-]+\.spec\.ts", spec)
        ]
        if invalid:
            raise ValueError(f"Specs must be files inside e2e/: {invalid}")
        test_command += ["--", *specs]
    elif settings_only:
        test_command += ["--", "e2e/admin-settings.spec.ts"]
    elif dashboard_only:
        test_command += ["--", "e2e/admin-dashboard-metrics.spec.ts"]
    elif not all_tests:
        test_command += [
            "--",
            "e2e/collaborator-profile.spec.ts",
            "e2e/admin-mfa-authorization.spec.ts",
            "e2e/admin-simulation-catalog.spec.ts",
            "e2e/admin-tutorials.spec.ts",
            "e2e/admin-operations-audit.spec.ts",
            "e2e/admin-dashboard-metrics.spec.ts",
            "e2e/admin-user-management.spec.ts",
            "e2e/admin-application-review.spec.ts",
            "e2e/collaborator-dashboard.spec.ts",
            "e2e/collaborator-activation.spec.ts",
            "e2e/collaborator-services.spec.ts",
            "e2e/collaborator-availability.spec.ts",
            "e2e/collaborator-requests.spec.ts",
            "e2e/collaborator-responses.spec.ts",
            "e2e/collaborator-notifications.spec.ts",
            "e2e/company-obligation-notification.spec.ts",
        ]
    return ([build_command] if production else []) + [test_command]


def plan_browser_server_commands(
    python: str, node: str, *, api_port: str
) -> tuple[list[str], list[str]]:
    return (
        [python, "-m", "uvicorn", "app.main:app", "--host", "localhost", "--port", api_port],
        [node, "scripts/preview-vite-api.mjs"],
    )


def _wait_for_browser_server(url: str, process: subprocess.Popen[bytes], label: str) -> None:
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        exit_code = process.poll()
        if exit_code is not None:
            raise RuntimeError(f"The {label} browser server exited during startup ({exit_code}).")
        try:
            with urlopen(url, timeout=0.5) as response:  # noqa: S310 - local fixed URLs only
                if response.status == 200:
                    return
        except (OSError, URLError):
            time.sleep(0.2)
    raise RuntimeError(f"The {label} browser server did not become ready within 30 seconds.")


def _ensure_browser_port_available(port: str, label: str) -> None:
    """Fail before startup rather than accidentally accepting another local server."""
    try:
        with socket.create_connection(("localhost", int(port)), timeout=0.25):
            pass
    except OSError:
        return
    raise RuntimeError(f"The {label} browser port {port} is already in use.")


def _start_production_browser_servers(environment: dict[str, str]) -> list[subprocess.Popen[bytes]]:
    backend_root = Path(__file__).resolve().parents[2]
    frontend_root = backend_root.parent / "frontend"
    api_port = environment.get("SAFE_PLAYWRIGHT_API_PORT", "18000")
    frontend_port = environment.get("SAFE_PLAYWRIGHT_FRONTEND_PORT", "15173")
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node is required for production browser tests.")
    _ensure_browser_port_available(api_port, "API")
    _ensure_browser_port_available(frontend_port, "frontend")
    server_environment = environment.copy()
    server_environment.update(
        SAFE_PLAYWRIGHT_API_PORT=api_port,
        SAFE_PLAYWRIGHT_FRONTEND_PORT=frontend_port,
        SAFE_API_PROXY_TARGET=f"http://localhost:{api_port}",
        SAFE_PREVIEW_HOST="localhost",
        SAFE_PREVIEW_PORT=frontend_port,
        SAFE_FRONTEND_BASE_URL=f"http://localhost:{frontend_port}",
    )
    api_command, frontend_command = plan_browser_server_commands(
        sys.executable, node, api_port=api_port
    )
    processes: list[subprocess.Popen[bytes]] = []
    try:
        api_log_path = backend_root / ".col-browser-api.log"
        with api_log_path.open("ab") as api_log:
            api_process = subprocess.Popen(  # noqa: S603 - fixed interpreter and module, no shell
                api_command,
                cwd=backend_root,
                env=server_environment,
                stdout=api_log,
                stderr=subprocess.STDOUT,
            )
        processes.append(api_process)
        _wait_for_browser_server(f"http://localhost:{api_port}/api/v1/health", api_process, "API")

        preview_log_path = backend_root / ".col-browser-preview.log"
        with preview_log_path.open("ab") as preview_log:
            preview_process = subprocess.Popen(  # noqa: S603 - fixed local script, no shell
                frontend_command,
                cwd=frontend_root,
                env=server_environment,
                stdout=preview_log,
                stderr=subprocess.STDOUT,
            )
        processes.append(preview_process)
        _wait_for_browser_server(f"http://localhost:{frontend_port}/", preview_process, "frontend")
        return processes
    except Exception:
        _stop_browser_servers(processes)
        raise


def _stop_browser_servers(processes: list[subprocess.Popen[bytes]]) -> None:
    for process in reversed(processes):
        if process.poll() is not None:
            continue
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)


async def _seed_tax_reminder(
    session: AsyncSession,
    client: Any,
    csrf: str,
    *,
    company_id: object,
    user_id: object,
    obligation_id: UUID,
) -> tuple[UUID, UUID, UUID]:
    """Create one calculated IVA obligation with a due reminder and its inbox notification."""
    instance_id = uuid4()
    calendar_id = uuid4()
    reminder_due_date = ecuador_today() + timedelta(days=8)
    reminder_days = 3
    reminder_as_of = reminder_due_date - timedelta(days=reminder_days)
    period_start = reminder_due_date.replace(day=1)
    next_month = (period_start.replace(day=28) + timedelta(days=4)).replace(day=1)
    period_end = next_month - timedelta(days=1)
    await session.execute(
        text(
            "INSERT INTO public.parametro_normativo "
            "(parametro_normativo_id,codigo,nombre,categoria,tipo_valor,valor,"
            "fuente,vigente_desde,activo) VALUES (:id,:code,'Calendario E2E',"
            "'TRIBUTARIO','TABLA',CAST(:value AS jsonb),"
            "'https://www.sri.gob.ec/calendario-responsabilidades-tributarias',"
            ":effective_on,true)"
        ),
        {
            "id": calendar_id,
            "code": f"SAFE_E2E_CAL_{calendar_id.hex[:10].upper()}",
            "value": '{"version":"SAFE-E2E"}',
            "effective_on": period_start,
        },
    )
    await session.execute(
        text(
            "INSERT INTO public.obligacion_empresa "
            "(obligacion_empresa_id,empresa_id,obligacion_id,periodo,periodo_hasta,"
            "periodicidad_aplicada,fecha_limite,fecha_calculada,parametro_feriados_id,"
            "estado_calculo,recordatorio_activo,antelacion_dias) "
            "VALUES (:id,:company,:obligation,:period_start,:period_end,'MENSUAL',"
            ":due_date,:due_date,:calendar,'CALCULADA',false,3)"
        ),
        {
            "id": instance_id,
            "company": UUID(str(company_id)),
            "obligation": obligation_id,
            "period_start": period_start,
            "period_end": period_end,
            "due_date": reminder_due_date,
            "calendar": calendar_id,
        },
    )
    await session.execute(
        text(
            "INSERT INTO public.preferencia_usuario "
            "(usuario_id,notificaciones_internas,notificaciones_correo,"
            "recordatorios_tributarios,notificaciones_contacto,"
            "notificaciones_suscripcion,frecuencia_resumen,modo_guiado) "
            "VALUES (:user_id,true,false,true,true,true,'SEMANAL',true) "
            "ON CONFLICT (usuario_id) DO UPDATE SET "
            "notificaciones_internas=true,notificaciones_correo=false,"
            "recordatorios_tributarios=true"
        ),
        {"user_id": user_id},
    )
    await session.commit()
    configured_reminder = await client.patch(
        f"/api/v1/companies/{company_id}/obligations/{instance_id}/reminder",
        json={"activo": True, "dias_anticipacion": reminder_days},
        headers={"X-CSRF-Token": csrf},
    )
    if configured_reminder.status_code != 200:
        raise RuntimeError("The company browser obligation reminder could not be configured.")
    reminders, reminder_email = await process_reminders(session, UUID(str(user_id)), reminder_as_of)
    if len(reminders) != 1 or reminder_email is not None:
        raise RuntimeError("The company browser tax-reminder notification was not created.")
    await session.commit()
    return instance_id, calendar_id, reminders[0]["notificacion_empresa_id"]


async def run(
    *,
    all_tests: bool,
    production: bool = False,
    dashboard_only: bool = False,
    settings_only: bool = False,
    specs: list[str] | None = None,
) -> int:
    temporary_storage = tempfile.TemporaryDirectory(prefix="safe-admin-review-e2e-")
    temporary_root = Path(temporary_storage.name).resolve()
    temporary_root.relative_to(Path(tempfile.gettempdir()).resolve())
    upload_root = temporary_root / "uploads"
    email_root = temporary_root / "email"
    settings = Settings(
        upload_storage_backend="local",
        upload_storage_dir=upload_root,
        email_sink_dir=email_root,
    )
    database_url = make_url(settings.async_database_url())
    validate_browser_fixture_target(
        database_url.database or "", settings.environment, database_url.host
    )
    engine = create_async_engine(database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    browser_servers: list[subprocess.Popen[bytes]] = []
    try:
        async with factory() as session:
            database = await session.scalar(text("SELECT current_database()"))
            validate_browser_fixture_target(str(database), settings.environment, database_url.host)
            user_id = application_id = admin_id = activation_application_id = None
            review_application_id = None
            management_admin_id = application_admin_id = tour_user_id = None
            tutorial_admin_id = None
            operations_incident_id: UUID | None = None
            operations_log_ids: list[UUID] = []
            operations_incident_code = f"SAFEOPS{uuid4().hex[:10].upper()}"
            operations_alert_ip = "198.51.100.77"
            admin_email = None
            review_applicant_email = None
            management_admin_email = management_admin_secret = None
            settings_admin_id: UUID | None = None
            settings_admin_email = settings_admin_secret = None
            tutorial_admin_email = tutorial_admin_secret = None
            application_admin_email = application_admin_secret = None
            company_user_id = company_id = service_id = recovery_user_id = None
            company_obligation_id: UUID | None = None
            company_obligation_instance_id: UUID | None = None
            company_obligation_calendar_id: UUID | None = None
            company_obligation_notification_id: UUID | None = None
            multi_company_user_id: UUID | None = None
            multi_company_email = None
            multi_company_ids: list[str] = []
            multi_company_names: list[str] = []
            multi_obligation_instance_id: UUID | None = None
            multi_obligation_calendar_id: UUID | None = None
            multi_obligation_notification_id: UUID | None = None
            sector_indicator_id = None
            sector_indicator_code = None
            sector_cluster_id = None
            company_ruc = tour_email = registration_ruc = None
            simulation_fixture_scenario_id: UUID | None = None
            simulation_fixture_code = f"SAFE_SIM_E2E_{uuid4().hex[:10].upper()}"
            request_ids: list[UUID] = []
            notification_id: UUID | None = None
            tutorial_ids: list[UUID] = []
            collaborator_tutorial_title = f"SAFE COL E2E {uuid4().hex[:10]}"
            shared_tutorial_title = f"SAFE TODOS E2E {uuid4().hex[:10]}"
            company_tutorial_title = f"SAFE EMPRESA E2E {uuid4().hex[:10]}"
            draft_tutorial_title = f"SAFE BORRADOR E2E {uuid4().hex[:10]}"
            admin_tutorial_title = f"SAFE ADMIN E2E {uuid4().hex[:10]}"
            try:
                user_id, email, application_id = await _create_identity(
                    session, role_code="COLABORADOR", profile=True
                )
                await session.execute(
                    text("UPDATE public.usuario SET nombres='Browser Ada' WHERE usuario_id=:id"),
                    {"id": user_id},
                )
                await session.execute(
                    text(
                        "UPDATE public.colaborador SET cv_url='private/e2e-only-key',"
                        "visible_marketplace=false WHERE usuario_id=:id"
                    ),
                    {"id": user_id},
                )
                admin_id, admin_email = await _create_actor(session, "ADMIN")
                management_admin_id, management_admin_email = await _create_actor(session, "ADMIN")
                management_admin_secret = new_secret()
                await session.execute(
                    text(
                        "UPDATE public.usuario SET mfa_secret_enc=pgp_sym_encrypt(:secret,:key),"
                        "mfa_habilitado=true,mfa_last_used_step=NULL WHERE usuario_id=:id"
                    ),
                    {
                        "id": management_admin_id,
                        "secret": management_admin_secret,
                        "key": MFA_KEY,
                    },
                )
                # admin-settings cambia la contraseña de su actor: necesita uno propio para
                # no dejar sin acceso a los specs que usan el admin de gestión (PROD-17).
                settings_admin_id, settings_admin_email = await _create_actor(session, "ADMIN")
                settings_admin_secret = new_secret()
                await session.execute(
                    text(
                        "UPDATE public.usuario SET mfa_secret_enc=pgp_sym_encrypt(:secret,:key),"
                        "mfa_habilitado=true,mfa_last_used_step=NULL WHERE usuario_id=:id"
                    ),
                    {"id": settings_admin_id, "secret": settings_admin_secret, "key": MFA_KEY},
                )
                operations_incident_id = uuid4()
                await session.execute(
                    text(
                        "INSERT INTO public.incidencia "
                        "(incidencia_id,codigo,codigo_error,titulo,descripcion,modulo,estado) "
                        "VALUES (:id,:code,'E2E-OPS-503','Incidencia operativa E2E',"
                        "'Fixture descartable para ADM-S6-10.','identity','ABIERTA')"
                    ),
                    {"id": operations_incident_id, "code": operations_incident_code},
                )
                operations_log_ids = [uuid4() for _ in range(3)]
                for index, log_id in enumerate(operations_log_ids):
                    await session.execute(
                        text(
                            "INSERT INTO public.log_sistema "
                            "(log_id,correo_usuario,direccion_ip,accion,modulo,created_at) "
                            "VALUES (:id,NULL,CAST(:ip AS inet),'AUTH_LOGIN_FAILURE','identity',"
                            ":created_at)"
                        ),
                        {
                            "id": log_id,
                            "ip": operations_alert_ip,
                            "created_at": datetime.now(UTC) - timedelta(seconds=60 - index * 10),
                        },
                    )
                tutorial_admin_id, tutorial_admin_email = await _create_actor(session, "ADMIN")
                tutorial_admin_secret = new_secret()
                await session.execute(
                    text(
                        "UPDATE public.usuario SET mfa_secret_enc=pgp_sym_encrypt(:secret,:key),"
                        "mfa_habilitado=true,mfa_last_used_step=NULL WHERE usuario_id=:id"
                    ),
                    {
                        "id": tutorial_admin_id,
                        "secret": tutorial_admin_secret,
                        "key": MFA_KEY,
                    },
                )
                application_admin_id, application_admin_email = await _create_actor(
                    session, "ADMIN"
                )
                application_admin_secret = new_secret()
                await session.execute(
                    text(
                        "UPDATE public.usuario SET mfa_secret_enc=pgp_sym_encrypt(:secret,:key),"
                        "mfa_habilitado=true,mfa_last_used_step=NULL WHERE usuario_id=:id"
                    ),
                    {
                        "id": application_admin_id,
                        "secret": application_admin_secret,
                        "key": MFA_KEY,
                    },
                )
                tour_user_id, tour_email = await create_user(session, role_code="EMPRESA")
                await session.execute(
                    text(
                        "UPDATE public.usuario SET nombres='Browser',apellidos='Tour',"
                        "ciudad='Quito' WHERE usuario_id=:id"
                    ),
                    {"id": tour_user_id},
                )
                activation_application_id, activation_email = await _create_application(session)
                review = await review_professional_application(
                    session,
                    activation_application_id,
                    actor_id=admin_id,
                    target_status="APROBADA",
                    reason=None,
                    activation_ttl_minutes=60,
                    review_evidence="Evidencia sintética del fixture de activación E2E.",
                )
                if review.activation is None:
                    raise RuntimeError("Activation fixture was not provisioned.")

                review_application_id, review_applicant_email = await _create_application(
                    session, include_cv=False
                )
                cv_key = f"applications/{review_application_id}/{uuid4()}"
                credential_key = f"applications/{review_application_id}/{uuid4()}"
                await session.execute(
                    text(
                        "UPDATE public.postulacion_profesional "
                        "SET nombres='Ada',apellidos='E2E Review' WHERE postulacion_id=:id"
                    ),
                    {"id": review_application_id},
                )
                for kind, key, name in [
                    ("CV", cv_key, "cv-e2e.pdf"),
                    ("CREDENCIAL", credential_key, "credencial-e2e.pdf"),
                ]:
                    await session.execute(
                        text(
                            "INSERT INTO public.postulacion_archivo "
                            "(postulacion_id,tipo,storage_key,nombre_original,content_type,"
                            "size_bytes,sha256,scan_status,scanner) "
                            "VALUES (:id,:kind,:key,:name,'application/pdf',:size,:sha,"
                            "'LIMPIO','CLAMAV')"
                        ),
                        {
                            "id": review_application_id,
                            "kind": kind,
                            "key": key,
                            "name": name,
                            "size": len(_APPLICATION_REVIEW_PDF),
                            "sha": hashlib.sha256(_APPLICATION_REVIEW_PDF).hexdigest(),
                        },
                    )
                storage = LocalPrivateObjectStorage(upload_root)
                for key in (cv_key, credential_key):
                    await storage.put(
                        key,
                        _APPLICATION_REVIEW_PDF,
                        "application/pdf",
                        hashlib.sha256(_APPLICATION_REVIEW_PDF).hexdigest(),
                    )
                await session.commit()

                recovery_user_id, recovery_email = await create_user(session)
                await session.commit()
                company_user_id, company_email = await create_company_user(session)
                async with api_client(settings) as company_client:
                    company_id, company_csrf = await _register_company(
                        session, company_client, company_email
                    )
                    sector_cluster_id = await session.scalar(
                        text(
                            "SELECT activity.cluster_predeterminado_id "
                            "FROM public.empresa company "
                            "JOIN public.actividad_economica activity "
                            "ON activity.actividad_economica_id=company.actividad_economica_id "
                            "WHERE company.empresa_id=:id"
                        ),
                        {"id": company_id},
                    )
                    if sector_cluster_id is None:
                        raise RuntimeError(
                            "The company sector browser fixture was not provisioned."
                        )
                    sector_indicator_id = uuid4()
                    sector_indicator_code = f"E2E_SECTOR_{sector_indicator_id.hex[:8].upper()}"
                    sector_indicator_name = (
                        f"Liquidez de prueba sectorial {sector_indicator_id.hex[:6].upper()}"
                    )
                    await session.execute(
                        text(
                            "INSERT INTO public.indicador "
                            "(indicador_id,codigo,factor,nombre,descripcion,formula,formula_validada,"
                            "interpretacion,unidad,fuente,fase,version_formula,peso_salud_financiera,"
                            "activo,umbral_bueno,umbral_regular,mejor_si_mayor) VALUES "
                            "(:id,:code,'LIQUIDEZ',:name,'Efectivo disponible frente a gastos.',"
                            "'EFECTIVO / 10',true,'Más alto es mejor.','VECES','Fixture E2E','MVP',"
                            "'1.0',0.2,false,8,4,true)"
                        ),
                        {
                            "id": sector_indicator_id,
                            "code": sector_indicator_code,
                            "name": sector_indicator_name,
                        },
                    )
                    await session.execute(
                        text(
                            "INSERT INTO public.cluster_indicador "
                            "(cluster_id,indicador_id,es_principal,activo) "
                            "VALUES (:cluster,:indicator,true,true)"
                        ),
                        {"cluster": sector_cluster_id, "indicator": sector_indicator_id},
                    )
                    await session.commit()
                    close = await _save_draft(
                        company_client,
                        company_id,
                        company_csrf,
                        _active_close_values(),
                        "2026-10-01",
                    )
                    if close.status_code != 200:
                        raise RuntimeError(
                            "The sector-indicator financial close fixture could not be saved."
                        )
                    confirmed = await _confirm(
                        company_client,
                        company_id,
                        close.json()["id"],
                        company_csrf,
                    )
                    if confirmed.status_code != 200:
                        raise RuntimeError(
                            "The sector-indicator financial close fixture could not be confirmed."
                        )
                    company_obligation_id = await session.scalar(
                        text(
                            "SELECT obligacion_id FROM public.obligacion "
                            "WHERE codigo='IVA_MENSUAL' AND activo"
                        )
                    )
                    if company_obligation_id is None:
                        raise RuntimeError("The published IVA obligation catalog entry is missing.")
                    (
                        company_obligation_instance_id,
                        company_obligation_calendar_id,
                        company_obligation_notification_id,
                    ) = await _seed_tax_reminder(
                        session,
                        company_client,
                        company_csrf,
                        company_id=company_id,
                        user_id=company_user_id,
                        obligation_id=company_obligation_id,
                    )
                    await session.commit()
                # SAFE-20: un usuario con dos empresas recibe el aviso de la empresa A mientras
                # trabaja con la empresa B; abrirlo debe activar A antes de navegar.
                multi_company_user_id, multi_company_email = await create_company_user(session)
                async with api_client(settings) as multi_client:
                    suffix = uuid4().hex[:6].upper()
                    multi_company_names = [f"Empresa Aviso {suffix}", f"Empresa Activa {suffix}"]
                    for name in multi_company_names:
                        registered_id, multi_csrf = await _register_company(
                            session, multi_client, multi_company_email
                        )
                        await session.execute(
                            text(
                                "UPDATE public.empresa SET nombre_comercial=:name "
                                "WHERE empresa_id=:id"
                            ),
                            {"name": name, "id": registered_id},
                        )
                        multi_company_ids.append(registered_id)
                    await session.commit()
                    (
                        multi_obligation_instance_id,
                        multi_obligation_calendar_id,
                        multi_obligation_notification_id,
                    ) = await _seed_tax_reminder(
                        session,
                        multi_client,
                        multi_csrf,
                        company_id=multi_company_ids[0],
                        user_id=multi_company_user_id,
                        obligation_id=company_obligation_id,
                    )
                company_ruc = await session.scalar(
                    text("SELECT ruc FROM public.empresa WHERE empresa_id=:id"),
                    {"id": company_id},
                )
                if company_ruc is None:
                    raise RuntimeError("The company browser fixture was not provisioned.")
                registration_ruc = await _unique_company_registration_ruc(session)

                collaborator_id = await session.scalar(
                    text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
                    {"id": user_id},
                )
                if collaborator_id is None:
                    raise RuntimeError("The collaborator browser profile was not provisioned.")
                service_id = await session.scalar(
                    text(
                        "INSERT INTO public.servicio_profesional "
                        "(colaborador_id,nombre,descripcion,duracion_estimada_minutos,"
                        "tarifa_referencial,modalidad) "
                        "VALUES (:collaborator,'Diagnóstico financiero',"
                        "'Servicio de fixture E2E COL-S6-07',60,75,'VIRTUAL') "
                        "RETURNING servicio_id"
                    ),
                    {"collaborator": collaborator_id},
                )
                if service_id is None:
                    raise RuntimeError("The collaborator browser service was not provisioned.")
                notification_id = await session.scalar(
                    text(
                        "INSERT INTO public.notificacion_colaborador "
                        "(colaborador_id,tipo,titulo,mensaje,prioridad,canal,estado_envio,sent_at) "
                        "VALUES (:collaborator,'NEW_REQUEST','E2E solicitud nueva',"
                        "'Revisa la bandeja de solicitudes.','ALTA','INTERNO','ENVIADO',"
                        "clock_timestamp()) RETURNING notificacion_colaborador_id"
                    ),
                    {"collaborator": collaborator_id},
                )
                if notification_id is None:
                    raise RuntimeError("The collaborator notification fixture was not provisioned.")

                tutorial_ids = [uuid4() for _ in range(5)]
                for tutorial_id, title, audience, state, order in [
                    (tutorial_ids[0], collaborator_tutorial_title, "COLABORADOR", "PUBLICADO", 900),
                    (tutorial_ids[1], shared_tutorial_title, "TODOS", "PUBLICADO", 901),
                    (tutorial_ids[2], company_tutorial_title, "EMPRESA", "PUBLICADO", 902),
                    (tutorial_ids[3], draft_tutorial_title, "COLABORADOR", "BORRADOR", 903),
                ]:
                    await session.execute(
                        text(
                            "INSERT INTO public.video_tutorial "
                            "(video_tutorial_id,titulo,descripcion,categoria,audiencia,url_video,"
                            "duracion_segundos,estado,orden_visualizacion) "
                            "VALUES (:id,:title,'E2E tutorial fixture','E2E Collaborator',"
                            ":audience,'   ',75,:state,:order)"
                        ),
                        {
                            "id": tutorial_id,
                            "title": title,
                            "audience": audience,
                            "state": state,
                            "order": order,
                        },
                    )

                tutorial_module_id = await session.scalar(
                    text("SELECT modulo_id FROM public.modulo WHERE codigo='TUTORIALES' AND activo")
                )
                if tutorial_module_id is None:
                    raise RuntimeError(
                        "The active tutorials module is required for the Admin fixture."
                    )
                await session.execute(
                    text(
                        "INSERT INTO public.video_tutorial "
                        "(video_tutorial_id,modulo_id,titulo,descripcion,categoria,audiencia,"
                        "url_video,url_miniatura,duracion_segundos,estado,orden_visualizacion,"
                        "created_by,updated_by) VALUES "
                        "(:id,:module,:title,:description,'E2E Admin',"
                        "'TODOS','https://media.example.test/admin-tutorial.mp4',NULL,60,'BORRADOR',"
                        "904,:actor,:actor)"
                    ),
                    {
                        "id": tutorial_ids[4],
                        "module": tutorial_module_id,
                        "title": admin_tutorial_title,
                        "description": "Fixture E2E Admin de solo desarrollo.",
                        "actor": tutorial_admin_id,
                    },
                )

                (
                    pending_id,
                    released_id,
                    accepted_id,
                    rejected_id,
                    lifecycle_id,
                    pre_release_cancel_id,
                ) = (uuid4() for _ in range(6))
                request_ids.extend(
                    [
                        pending_id,
                        released_id,
                        accepted_id,
                        rejected_id,
                        lifecycle_id,
                        pre_release_cancel_id,
                    ]
                )
                preferred_date = date.today() + timedelta(days=30)
                response_timezone = ZoneInfo("America/Guayaquil")
                local_today = datetime.now(response_timezone).date()
                days_until_monday = (8 - local_today.isoweekday()) % 7 or 7
                response_date = local_today + timedelta(days=days_until_monday)
                response_start = (
                    datetime.combine(response_date, wall_time(9))
                    .replace(tzinfo=response_timezone)
                    .astimezone(UTC)
                )
                await session.execute(
                    text("DELETE FROM public.horario_disponibilidad WHERE colaborador_id=:id"),
                    {"id": collaborator_id},
                )
                await session.execute(
                    text(
                        "INSERT INTO public.solicitud_contacto "
                        "(solicitud_contacto_id,empresa_id,colaborador_id,servicio_id,"
                        "fecha_preferida,hora_preferida,descripcion,estado,monto_cotizado,"
                        "contacto_liberado_at,fecha_respuesta) VALUES "
                        "(:pending,:company,:collaborator,:service,:preferred_date,'09:30',"
                        "'Browser SAFE S6-07 pendiente','ENVIADA',75,NULL,NULL),"
                        "(:released,:company,:collaborator,:service,:preferred_date,'10:30',"
                        "'Browser SAFE S6-07 liberada','CONTACTO_LIBERADO',75,clock_timestamp(),"
                        "clock_timestamp())"
                    ),
                    {
                        "pending": pending_id,
                        "released": released_id,
                        "company": UUID(company_id),
                        "collaborator": collaborator_id,
                        "service": service_id,
                        "preferred_date": preferred_date,
                    },
                )
                appointment_start = datetime.now(UTC) + timedelta(days=30)
                await session.execute(
                    text(
                        "INSERT INTO public.solicitud_contacto "
                        "(solicitud_contacto_id,empresa_id,colaborador_id,servicio_id,"
                        "fecha_preferida,hora_preferida,descripcion,estado,fecha_slot_inicio,"
                        "fecha_slot_fin,monto_cotizado) VALUES "
                        "(:accepted,:company,:collaborator,:service,:response_date,'09:00',"
                        "'Browser SAFE S6-08 aceptar','ENVIADA',:slot_start,:slot_end,75),"
                        "(:rejected,:company,:collaborator,:service,:response_date,'10:00',"
                        "'Browser SAFE S6-08 rechazar','ENVIADA',:reject_start,:reject_end,75)"
                    ),
                    {
                        "accepted": accepted_id,
                        "rejected": rejected_id,
                        "company": UUID(company_id),
                        "collaborator": collaborator_id,
                        "service": service_id,
                        "response_date": response_date,
                        "slot_start": response_start,
                        "slot_end": response_start + timedelta(minutes=60),
                        "reject_start": response_start + timedelta(minutes=60),
                        "reject_end": response_start + timedelta(minutes=120),
                    },
                )
                await session.execute(
                    text(
                        "INSERT INTO public.pago "
                        "(solicitud_contacto_id,tipo_pago,monto,moneda,proveedor,"
                        "referencia_transaccion,estado,fecha_confirmacion,comision_porcentaje,"
                        "comision,neto_profesional) VALUES "
                        "(:accepted,'CONTACTO_PROFESIONAL',75,'USD','SAFE_MOCK',"
                        ":accepted_reference,'APROBADO',clock_timestamp(),0,0,75),"
                        "(:rejected,'CONTACTO_PROFESIONAL',75,'USD','SAFE_MOCK',"
                        ":rejected_reference,'APROBADO',clock_timestamp(),0,0,75)"
                    ),
                    {
                        "accepted": accepted_id,
                        "accepted_reference": f"browser-accept-{uuid4().hex}",
                        "rejected": rejected_id,
                        "rejected_reference": f"browser-reject-{uuid4().hex}",
                    },
                )
                await session.execute(
                    text(
                        "INSERT INTO public.cita "
                        "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
                        "modalidad,estado,enlace_reunion,ubicacion) "
                        "VALUES (:request,:collaborator,:start,:end,'VIRTUAL','CONFIRMADA',"
                        "'https://meet.example/s6-07-session','Sala SAFE S6-07')"
                    ),
                    {
                        "request": released_id,
                        "collaborator": collaborator_id,
                        "start": appointment_start,
                        "end": appointment_start + timedelta(minutes=60),
                    },
                )
                lifecycle_start = appointment_start + timedelta(hours=3)
                lifecycle_local = lifecycle_start.astimezone(response_timezone)
                cancel_start = lifecycle_start + timedelta(hours=3)
                cancel_local = cancel_start.astimezone(response_timezone)
                await session.execute(
                    text(
                        "INSERT INTO public.solicitud_contacto "
                        "(solicitud_contacto_id,empresa_id,colaborador_id,servicio_id,"
                        "fecha_preferida,hora_preferida,descripcion,estado,monto_cotizado,"
                        "fecha_slot_inicio,fecha_slot_fin,zona_horaria_cotizada,"
                        "servicio_nombre_cotizado,servicio_descripcion_cotizada,"
                        "duracion_cotizada_minutos,modalidad_cotizada,contacto_liberado_at,"
                        "respuesta_expira_at,fecha_respuesta) VALUES "
                        "(:lifecycle,:company,:collaborator,:service,:lifecycle_date,"
                        ":lifecycle_time,'Browser SAFE Marketplace reprogramación y cancelación',"
                        "'CONTACTO_LIBERADO',75,:lifecycle_start,:lifecycle_end,"
                        "'America/Guayaquil','Diagnóstico financiero',"
                        "'Servicio de fixture para cambios de cita.',60,'VIRTUAL',"
                        "clock_timestamp(),clock_timestamp()+interval '7 days',clock_timestamp()),"
                        "(:cancel,:company,:collaborator,:service,:cancel_date,:cancel_time,"
                        "'Browser SAFE Marketplace cancelación antes del contacto','ENVIADA',"
                        "45,:cancel_start,:cancel_end,'America/Guayaquil',"
                        "'Diagnóstico financiero','Servicio de fixture para cancelar.',60,"
                        "'VIRTUAL',NULL,clock_timestamp()+interval '7 days',NULL)"
                    ),
                    {
                        "lifecycle": lifecycle_id,
                        "cancel": pre_release_cancel_id,
                        "company": UUID(company_id),
                        "collaborator": collaborator_id,
                        "service": service_id,
                        "lifecycle_date": lifecycle_local.date(),
                        "lifecycle_time": lifecycle_local.time().replace(tzinfo=None),
                        "lifecycle_start": lifecycle_start,
                        "lifecycle_end": lifecycle_start + timedelta(minutes=60),
                        "cancel_date": cancel_local.date(),
                        "cancel_time": cancel_local.time().replace(tzinfo=None),
                        "cancel_start": cancel_start,
                        "cancel_end": cancel_start + timedelta(minutes=60),
                    },
                )
                await session.execute(
                    text(
                        "INSERT INTO public.pago "
                        "(solicitud_contacto_id,tipo_pago,monto,moneda,proveedor,"
                        "referencia_transaccion,estado,fecha_confirmacion,comision_porcentaje,"
                        "comision,neto_profesional) VALUES "
                        "(:lifecycle,'CONTACTO_PROFESIONAL',75,'USD','SAFE_MOCK',"
                        ":lifecycle_reference,'APROBADO',clock_timestamp(),0,0,75),"
                        "(:cancel,'CONTACTO_PROFESIONAL',45,'USD','SAFE_MOCK',"
                        ":cancel_reference,'APROBADO',clock_timestamp(),0,0,45)"
                    ),
                    {
                        "lifecycle": lifecycle_id,
                        "lifecycle_reference": f"browser-lifecycle-{uuid4().hex}",
                        "cancel": pre_release_cancel_id,
                        "cancel_reference": f"browser-cancel-{uuid4().hex}",
                    },
                )
                await session.execute(
                    text(
                        "INSERT INTO public.cita "
                        "(solicitud_contacto_id,colaborador_id,fecha_inicio,fecha_fin,"
                        "zona_horaria,modalidad,estado,enlace_reunion,ubicacion) "
                        "VALUES (:request,:collaborator,:start,:end,'America/Guayaquil',"
                        "'VIRTUAL','CONFIRMADA','https://meet.example/safe-lifecycle',NULL)"
                    ),
                    {
                        "request": lifecycle_id,
                        "collaborator": collaborator_id,
                        "start": lifecycle_start,
                        "end": lifecycle_start + timedelta(minutes=60),
                    },
                )
                simulation_fixture_scenario_id = uuid4()
                await session.execute(
                    text(
                        "INSERT INTO public.escenario_simulacion "
                        "(escenario_id,codigo,nombre,categoria,descripcion,activo,"
                        "created_by,updated_by) "
                        "VALUES (:id,:code,:name,'FINANCIERO',:description,false,:admin,:admin)"
                    ),
                    {
                        "id": simulation_fixture_scenario_id,
                        "code": simulation_fixture_code,
                        "name": f"SAFE E2E Simulación {simulation_fixture_code}",
                        "description": "Fixture temporal para verificar revisión de fórmula.",
                        "admin": management_admin_id,
                    },
                )
                await session.execute(
                    text(
                        "INSERT INTO public.variable_escenario "
                        "(escenario_id,codigo,nombre,tipo_dato,unidad,valor_minimo,valor_maximo) "
                        "VALUES (:id,'E2E_AMOUNT','Monto E2E','NUMERO','USD',0,100000)"
                    ),
                    {"id": simulation_fixture_scenario_id},
                )
                await session.execute(
                    text(
                        "INSERT INTO public.resultado_escenario "
                        "(escenario_id,codigo,nombre,formula,formula_validada,tipo_resultado,"
                        "version_formula) VALUES (:id,'E2E_RESULT','Resultado E2E',"
                        "'E2E_AMOUNT * 2',true,'NUMERO',7)"
                    ),
                    {"id": simulation_fixture_scenario_id},
                )
                await session.commit()
                environment = os.environ.copy()
                environment.update(
                    SAFE_E2E_ADMIN_EMAIL=admin_email,
                    SAFE_E2E_ADMIN_PASSWORD=_ADMIN_BROWSER_PASSWORD,
                    SAFE_E2E_MANAGEMENT_ADMIN_EMAIL=management_admin_email,
                    SAFE_E2E_MANAGEMENT_ADMIN_PASSWORD=_ADMIN_BROWSER_PASSWORD,
                    SAFE_E2E_MANAGEMENT_ADMIN_TOTP_SECRET=management_admin_secret,
                    SAFE_E2E_OPERATIONS_ADMIN_EMAIL=management_admin_email,
                    SAFE_E2E_OPERATIONS_ADMIN_PASSWORD=_ADMIN_BROWSER_PASSWORD,
                    SAFE_E2E_OPERATIONS_ADMIN_TOTP_SECRET=management_admin_secret,
                    SAFE_E2E_OPERATIONS_INCIDENT_ID=str(operations_incident_id),
                    SAFE_E2E_OPERATIONS_INCIDENT_CODE=operations_incident_code,
                    SAFE_E2E_OPERATIONS_ALERT_IP=operations_alert_ip,
                    SAFE_E2E_DASHBOARD_ADMIN_EMAIL=settings_admin_email,
                    SAFE_E2E_DASHBOARD_ADMIN_PASSWORD=_ADMIN_BROWSER_PASSWORD,
                    SAFE_E2E_DASHBOARD_ADMIN_TOTP_SECRET=settings_admin_secret,
                    SAFE_E2E_SIMULATION_RESULT_CODE="E2E_RESULT",
                    SAFE_E2E_TUTORIAL_ADMIN_EMAIL=tutorial_admin_email,
                    SAFE_E2E_TUTORIAL_ADMIN_PASSWORD=_ADMIN_BROWSER_PASSWORD,
                    SAFE_E2E_TUTORIAL_ADMIN_TOTP_SECRET=tutorial_admin_secret,
                    SAFE_E2E_ADMIN_TUTORIAL_TITLE=admin_tutorial_title,
                    SAFE_E2E_APPLICATION_ADMIN_EMAIL=application_admin_email,
                    SAFE_E2E_APPLICATION_ADMIN_PASSWORD=_ADMIN_BROWSER_PASSWORD,
                    SAFE_E2E_APPLICATION_ADMIN_TOTP_SECRET=application_admin_secret,
                    SAFE_MFA_ENCRYPTION_KEY=MFA_KEY,
                    SAFE_E2E_COLLABORATOR_EMAIL=email,
                    SAFE_E2E_COLLABORATOR_PASSWORD=_PASSWORD,
                    SAFE_E2E_PENDING_REQUEST_ID=str(pending_id),
                    SAFE_E2E_RELEASED_REQUEST_ID=str(released_id),
                    SAFE_E2E_ACCEPT_REQUEST_ID=str(accepted_id),
                    SAFE_E2E_REJECT_REQUEST_ID=str(rejected_id),
                    SAFE_E2E_MARKETPLACE_LIFECYCLE_ID=str(lifecycle_id),
                    SAFE_E2E_MARKETPLACE_CANCEL_ID=str(pre_release_cancel_id),
                    SAFE_E2E_NOTIFICATION_ID=str(notification_id),
                    SAFE_E2E_COLLABORATOR_TUTORIAL_TITLE=collaborator_tutorial_title,
                    SAFE_E2E_SHARED_TUTORIAL_TITLE=shared_tutorial_title,
                    SAFE_E2E_COMPANY_TUTORIAL_TITLE=company_tutorial_title,
                    SAFE_E2E_COMPANY_RUC=company_ruc,
                    SAFE_E2E_REGISTRATION_RUC=registration_ruc,
                    SAFE_E2E_RECOVERY_EMAIL=recovery_email,
                    SAFE_E2E_COMPANY_EMAIL=company_email,
                    SAFE_E2E_COMPANY_PASSWORD=VALID_CREDENTIAL,
                    SAFE_E2E_OBLIGATION_ID=str(company_obligation_instance_id),
                    SAFE_E2E_OBLIGATION_NOTIFICATION_ID=str(company_obligation_notification_id),
                    SAFE_E2E_MULTI_COMPANY_EMAIL=multi_company_email,
                    SAFE_E2E_MULTI_COMPANY_NOTICE_NAME=multi_company_names[0],
                    SAFE_E2E_MULTI_COMPANY_ACTIVE_NAME=multi_company_names[1],
                    SAFE_E2E_MULTI_OBLIGATION_ID=str(multi_obligation_instance_id),
                    SAFE_E2E_MULTI_OBLIGATION_NOTIFICATION_ID=str(multi_obligation_notification_id),
                    SAFE_E2E_SECTOR_INDICATOR_CODE=sector_indicator_code,
                    SAFE_E2E_SECTOR_INDICATOR_NAME=sector_indicator_name,
                    SAFE_E2E_TOUR_USER_EMAIL=tour_email,
                    SAFE_E2E_DRAFT_TUTORIAL_TITLE=draft_tutorial_title,
                    SAFE_E2E_ACTIVATION_EMAIL=activation_email,
                    SAFE_E2E_ACTIVATION_TOKEN=review.activation.token,
                    SAFE_E2E_APPLICATION_EMAIL=review_applicant_email,
                    SAFE_UPLOAD_STORAGE_BACKEND="local",
                    SAFE_UPLOAD_STORAGE_DIR=str(upload_root),
                    SAFE_EMAIL_SINK_DIR=str(email_root),
                    SAFE_EMAIL_BACKEND="sink",
                    SAFE_DEV_MAILBOX_ENABLED="true",
                    SAFE_PLAYWRIGHT_PRODUCTION="1" if production else "0",
                )
                npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
                if not npm:
                    raise RuntimeError("npm is required for browser tests.")
                for command in plan_browser_commands(
                    npm,
                    all_tests=all_tests,
                    production=production,
                    dashboard_only=dashboard_only,
                    settings_only=settings_only,
                    specs=specs,
                ):
                    command_environment = environment
                    if production and command[1:3] == ["run", "test:e2e"]:
                        browser_servers = _start_production_browser_servers(environment)
                        command_environment = environment | {
                            "SAFE_PLAYWRIGHT_EXTERNAL_SERVERS": "1"
                        }
                    completed = await asyncio.to_thread(
                        subprocess.run,  # noqa: S603 - fixed npm commands, no shell interpolation
                        command,
                        cwd=Path(__file__).resolve().parents[3] / "frontend",
                        env=command_environment,
                        check=False,
                    )
                    print(f"Browser command exited with status {completed.returncode}.")
                    if completed.returncode != 0:
                        return completed.returncode
                # PROD-19: auditar los datos que dejaron los flujos reales antes de limpiarlos.
                async with factory() as audit_session:
                    counts = (
                        await audit_session.execute(
                            text(
                                "SELECT (SELECT count(*) FROM public.registro_financiero),"
                                "(SELECT count(*) FROM public.resultado_indicador),"
                                "(SELECT count(*) FROM public.solicitud_contacto),"
                                "(SELECT count(*) FROM public.cita),"
                                "(SELECT count(*) FROM public.simulacion),"
                                "(SELECT count(*) FROM public.sesion_usuario)"
                            )
                        )
                    ).one()
                    await audit_session.rollback()
                    audit = summarize(await run_integrity_audit(audit_session))
                print(
                    "Audited rows: registros={} indicadores={} solicitudes={} citas={} "
                    "simulaciones={} sesiones={}".format(*counts)
                )
                print(
                    "Integrity audit: "
                    f"{audit['invariants_checked']} invariants, {audit['errors']} errors, "
                    f"{audit['warnings']} warnings."
                )
                for finding in audit["findings"]:  # type: ignore[attr-defined]
                    print(f"  {finding['severity']} {finding['code']}: {finding['count']}")
                return 1 if audit["errors"] else 0
            finally:
                await session.rollback()
                try:
                    _stop_browser_servers(browser_servers)
                finally:
                    try:
                        if simulation_fixture_scenario_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.escenario_simulacion WHERE escenario_id=:id"
                                ),
                                {"id": simulation_fixture_scenario_id},
                            )
                            await session.commit()
                        if operations_incident_id is not None:
                            await session.execute(
                                text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
                                {"id": operations_incident_id},
                            )
                            await session.execute(
                                text("DELETE FROM public.incidencia WHERE incidencia_id=:id"),
                                {"id": operations_incident_id},
                            )
                            await session.commit()
                        if operations_log_ids:
                            await session.execute(
                                text("DELETE FROM public.log_sistema WHERE log_id=ANY(:ids)"),
                                {"ids": operations_log_ids},
                            )
                            await session.commit()
                        if activation_application_id is not None and admin_id is not None:
                            await cleanup_activation(
                                session,
                                application_id=activation_application_id,
                                actor_ids=[admin_id],
                            )
                        if review_application_id is not None:
                            await cleanup_activation(
                                session,
                                application_id=review_application_id,
                                actor_ids=[],
                            )
                        if request_ids:
                            await session.execute(
                                text(
                                    "DELETE FROM public.pago WHERE solicitud_contacto_id=ANY(:ids)"
                                ),
                                {"ids": request_ids},
                            )
                            await session.commit()
                        if tutorial_ids:
                            await session.execute(
                                text(
                                    "DELETE FROM public.auditoria_cambio "
                                    "WHERE registro_id=ANY(CAST(:ids AS uuid[]))"
                                ),
                                {"ids": tutorial_ids},
                            )
                            await session.execute(
                                text(
                                    "DELETE FROM public.video_tutorial "
                                    "WHERE video_tutorial_id=ANY(:ids)"
                                ),
                                {"ids": tutorial_ids},
                            )
                            await session.commit()
                        if notification_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.notificacion_colaborador "
                                    "WHERE notificacion_colaborador_id=:id"
                                ),
                                {"id": notification_id},
                            )
                            await session.commit()
                            await session.execute(
                                text(
                                    "DELETE FROM public.solicitud_contacto "
                                    "WHERE solicitud_contacto_id=ANY(:ids)"
                                ),
                                {"ids": request_ids},
                            )
                            await session.commit()
                        if service_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.servicio_profesional WHERE servicio_id=:id"
                                ),
                                {"id": service_id},
                            )
                            await session.commit()
                        if company_id is not None:
                            await _delete_company_simulations(session, UUID(company_id))
                        if company_id is not None:
                            await _cleanup_confirmed(session, company_id)
                        if sector_indicator_id is not None:
                            if company_id is not None:
                                await session.execute(
                                    text(
                                        "DELETE FROM public.indicador_principal_empresa "
                                        "WHERE empresa_id=:company_id"
                                    ),
                                    {"company_id": company_id},
                                )
                            await session.execute(
                                text("DELETE FROM public.cluster_indicador WHERE indicador_id=:id"),
                                {"id": sector_indicator_id},
                            )
                            await session.execute(
                                text("DELETE FROM public.indicador WHERE indicador_id=:id"),
                                {"id": sector_indicator_id},
                            )
                            await session.commit()
                        if company_obligation_notification_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.notificacion_empresa "
                                    "WHERE notificacion_empresa_id=:id"
                                ),
                                {"id": company_obligation_notification_id},
                            )
                            await session.commit()
                        if company_obligation_instance_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.obligacion_empresa "
                                    "WHERE obligacion_empresa_id=:id"
                                ),
                                {"id": company_obligation_instance_id},
                            )
                            await session.commit()
                        if company_obligation_calendar_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.parametro_normativo "
                                    "WHERE parametro_normativo_id=:id"
                                ),
                                {"id": company_obligation_calendar_id},
                            )
                            await session.commit()
                        if multi_obligation_notification_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.notificacion_empresa "
                                    "WHERE notificacion_empresa_id=:id"
                                ),
                                {"id": multi_obligation_notification_id},
                            )
                        if multi_obligation_instance_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.obligacion_empresa "
                                    "WHERE obligacion_empresa_id=:id"
                                ),
                                {"id": multi_obligation_instance_id},
                            )
                        if multi_obligation_calendar_id is not None:
                            await session.execute(
                                text(
                                    "DELETE FROM public.parametro_normativo "
                                    "WHERE parametro_normativo_id=:id"
                                ),
                                {"id": multi_obligation_calendar_id},
                            )
                        await session.commit()
                        if multi_company_user_id is not None:
                            # Sin empresa_id, la limpieza borra todas las empresas del usuario.
                            await _cleanup_registration(session, multi_company_user_id, None)
                        if company_user_id is not None:
                            await _cleanup_registration(session, company_user_id, company_id)
                        if recovery_user_id is not None:
                            await cleanup_user(session, recovery_user_id)
                        if user_id is not None and application_id is not None:
                            await _cleanup(
                                session,
                                user_ids=[user_id],
                                application_ids=[application_id],
                            )
                        if tour_user_id is not None:
                            await cleanup_user(session, tour_user_id)
                        if management_admin_id is not None:
                            await cleanup_user(session, management_admin_id)
                        if settings_admin_id is not None:
                            await cleanup_user(session, settings_admin_id)
                        if tutorial_admin_id is not None:
                            await cleanup_user(session, tutorial_admin_id)
                        if application_admin_id is not None:
                            await cleanup_user(session, application_admin_id)
                    finally:
                        print("Disposable collaborator and request fixtures cleaned.")
    finally:
        await engine.dispose()
        temporary_storage.cleanup()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--all", action="store_true", help="Run the entire Playwright suite.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--production",
        action="store_true",
        help="Build fresh assets and test Vite preview (default; kept for CI compatibility).",
    )
    mode.add_argument(
        "--dev",
        action="store_true",
        help="Test the Vite dev server (StrictMode doubles reads; some recovery specs fail).",
    )
    parser.add_argument(
        "--dashboard-only",
        action="store_true",
        help="Run only the Admin dashboard metrics browser test.",
    )
    parser.add_argument(
        "--settings-only",
        action="store_true",
        help="Run only the Admin settings browser test.",
    )
    parser.add_argument(
        "--spec",
        action="append",
        dest="specs",
        help="Run only this Playwright spec (repeatable), e.g. e2e/plans.spec.ts.",
    )
    arguments = parser.parse_args()
    raise SystemExit(
        asyncio.run(
            run(
                all_tests=arguments.all,
                production=not arguments.dev,
                dashboard_only=arguments.dashboard_only,
                settings_only=arguments.settings_only,
                specs=arguments.specs,
            )
        )
    )
