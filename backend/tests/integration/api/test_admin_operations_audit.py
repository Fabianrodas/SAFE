"""Admin operational history is database-backed, redacted, and permissioned."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_OPERATIONS = "/api/v1/admin/operations-audit"
_ECUADOR = ZoneInfo("America/Guayaquil")
_SECURITY_ALERTS = "/api/v1/admin/security-alerts"


async def _delete_logs(session: AsyncSession, log_ids: list[UUID]) -> None:
    if log_ids:
        await session.execute(
            text("DELETE FROM public.log_sistema WHERE log_id=ANY(:ids)"), {"ids": log_ids}
        )
        await session.commit()


async def _delete_incident(session: AsyncSession, incident_id: UUID) -> None:
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"), {"id": incident_id}
    )
    await session.execute(
        text("DELETE FROM public.incidencia WHERE incidencia_id=:id"), {"id": incident_id}
    )
    await session.commit()


async def _insert_login_event(
    session: AsyncSession,
    *,
    log_id: UUID,
    ip: str,
    action: str,
    created_at: datetime,
    email: str | None = None,
) -> None:
    await session.execute(
        text(
            "INSERT INTO public.log_sistema "
            "(log_id,correo_usuario,direccion_ip,accion,modulo,created_at) "
            "VALUES (:id,:email,CAST(:ip AS inet),:action,'identity',:created_at)"
        ),
        {
            "id": log_id,
            "email": email,
            "ip": ip,
            "action": action,
            "created_at": created_at,
        },
    )


@pytest.mark.asyncio
async def test_admin_operations_and_security_alerts_require_admin_access(
    migrated_database: str, db_session: AsyncSession
) -> None:
    company_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as anonymous:
            anonymous_operations = await anonymous.get(_OPERATIONS)
            anonymous_alerts = await anonymous.get(_SECURITY_ALERTS)

        async with api_client(settings) as company:
            csrf = await csrf_token(company)
            login = await company.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied_operations = await company.get(_OPERATIONS)
            denied_alerts = await company.get(_SECURITY_ALERTS)
            denied_mutation = await company.post(f"{_OPERATIONS}/incidents/{uuid4()}/resolve")

        assert anonymous_operations.status_code == 401
        assert anonymous_alerts.status_code == 401
        assert denied_operations.status_code == 403
        assert denied_operations.json()["error"]["code"] == "ADMIN_REQUIRED"
        assert denied_alerts.status_code == 403
        assert denied_mutation.status_code == 403
    finally:
        await cleanup_user(db_session, company_id)


@pytest.mark.asyncio
async def test_invalid_login_is_logged_without_account_or_credential_values(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    started_at = datetime.now(UTC)
    try:
        async with api_client(settings) as client:
            csrf = await csrf_token(client)
            known = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": "Wrong-password-11!", "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            unknown = await client.post(
                "/api/v1/auth/login",
                json={
                    "correo": f"not-registered-{uuid4().hex}@example.com",
                    "password": "Wrong-password-11!",
                    "recordarme": False,
                },
                headers={"X-CSRF-Token": csrf},
            )

        assert known.status_code == unknown.status_code == 401
        assert (
            known.json()["error"]["code"]
            == unknown.json()["error"]["code"]
            == "INVALID_CREDENTIALS"
        )
        rows = (
            (
                await db_session.execute(
                    text(
                        "SELECT log_id,usuario_id,correo_usuario,direccion_ip::text AS ip,accion "
                        "FROM public.log_sistema WHERE accion='AUTH_LOGIN_FAILURE' "
                        "AND created_at>=:started_at ORDER BY created_at,log_id"
                    ),
                    {"started_at": started_at},
                )
            )
            .mappings()
            .all()
        )
        assert len(rows) == 2
        assert all(row["usuario_id"] is None for row in rows)
        assert all(row["correo_usuario"] is None for row in rows)
        assert all(row["accion"] == "AUTH_LOGIN_FAILURE" for row in rows)
        assert all(row["ip"] for row in rows)
        await _delete_logs(db_session, [row["log_id"] for row in rows])
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_admin_reads_real_operations_and_only_qualified_security_alerts(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    incident_id = uuid4()
    unrelated_incident_id = uuid4()
    audit_id = uuid4()
    ids = [uuid4() for _ in range(22)]
    now = datetime.now(UTC)
    qualified_ip = "198.51.100.31"
    below_threshold_ip = "198.51.100.32"
    interrupted_streak_ip = "198.51.100.33"
    try:
        await db_session.execute(
            text(
                "INSERT INTO public.incidencia "
                "(incidencia_id,codigo,codigo_error,titulo,descripcion,modulo,estado) "
                "VALUES (:id,'ROADMAP-OPS-01','OPS-500','Error temporal',"
                "'No se pudo completar; password=incident-secret', 'identity','ABIERTA'),"
                "(:other_id,'EXISTING-OPS-02','OPS-OTHER','Otra incidencia',"
                "'Incidencia previa de otra operación','billing','ABIERTA')"
            ),
            {"id": incident_id, "other_id": unrelated_incident_id},
        )
        await db_session.execute(
            text(
                "INSERT INTO public.auditoria_cambio "
                "(auditoria_cambio_id,usuario_id,tabla_afectada,registro_id,accion,"
                "valores_anteriores,valores_nuevos) "
                "VALUES (:audit,:actor,'usuario',:record,'UPDATE',CAST(:before AS jsonb),"
                "CAST(:values AS jsonb))"
            ),
            {
                "audit": audit_id,
                "actor": admin_id,
                "record": incident_id,
                "before": '{"estado":"ACTIVO"}',
                "values": '{"access_token":"must-not-leak","nested":{"password":"also-secret"}}',
            },
        )
        for index in range(3):
            await _insert_login_event(
                db_session,
                log_id=ids[index],
                ip=qualified_ip,
                action="AUTH_LOGIN_FAILURE",
                created_at=now - timedelta(minutes=5 - index),
                email="private-account@example.test",
            )
        for index in range(2):
            await _insert_login_event(
                db_session,
                log_id=ids[3 + index],
                ip=below_threshold_ip,
                action="AUTH_LOGIN_FAILURE",
                created_at=now - timedelta(minutes=4 - index),
            )
        await _insert_login_event(
            db_session,
            log_id=ids[5],
            ip=interrupted_streak_ip,
            action="AUTH_LOGIN_FAILURE",
            created_at=now - timedelta(minutes=7),
        )
        await _insert_login_event(
            db_session,
            log_id=ids[6],
            ip=interrupted_streak_ip,
            action="AUTH_LOGIN_SUCCESS",
            created_at=now - timedelta(minutes=6),
        )
        for index in range(2):
            await _insert_login_event(
                db_session,
                log_id=ids[7 + index],
                ip=interrupted_streak_ip,
                action="AUTH_LOGIN_FAILURE",
                created_at=now - timedelta(minutes=5 - index),
            )
        for index in range(3):
            await _insert_login_event(
                db_session,
                log_id=ids[9 + index],
                ip="198.51.100.34",
                action="AUTH_LOGIN_FAILURE",
                created_at=now - timedelta(minutes=20 - index),
            )
        for index in range(10):
            await _insert_login_event(
                db_session,
                log_id=ids[12 + index],
                ip="198.51.100.35",
                action="AUTH_LOGIN_FAILURE",
                created_at=now - timedelta(seconds=20 - index),
            )
        await db_session.commit()

        async with api_client(settings) as admin:
            await _login_admin(admin, email, secret)
            operations = await admin.get(_OPERATIONS)
            alerts = await admin.get(_SECURITY_ALERTS)
            tamper = await admin.patch(
                f"{_OPERATIONS}/audits/{audit_id}", json={"accion": "DELETE"}
            )

        assert operations.status_code == 200, operations.text
        body = operations.json()
        incident = next(row for row in body["incidents"] if row["id"] == str(incident_id))
        assert {row["id"] for row in body["incidents"]} >= {
            str(incident_id),
            str(unrelated_incident_id),
        }
        assert incident == {
            "id": str(incident_id),
            "codigo": "ROADMAP-OPS-01",
            "codigo_error": "OPS-500",
            "titulo": "Error temporal",
            "descripcion": "No se pudo completar; password=***",
            "modulo": "identity",
            "estado": "ABIERTA",
            "created_at": incident["created_at"],
            "updated_at": incident["updated_at"],
            "resolved_at": None,
            "log_id": None,
        }
        assert body["has_more"] == {"incidents": False, "logs": False, "audits": False}
        audit = next(row for row in body["audits"] if row["id"] == str(audit_id))
        assert audit["valores_nuevos"] == {
            "access_token": "***",
            "nested": {"password": "***"},
        }
        assert "must-not-leak" not in operations.text
        assert "also-secret" not in operations.text
        assert tamper.status_code == 404

        assert alerts.status_code == 200, alerts.text
        alert_body = alerts.json()
        assert alert_body["ventana_minutos"] == 10
        assert alert_body["umbral_intentos"] == 3
        alerts_by_ip = {item["direccion_ip"]: item for item in alert_body["items"]}
        assert qualified_ip in alerts_by_ip
        assert "198.51.100.35" in alerts_by_ip
        assert below_threshold_ip not in alerts_by_ip
        assert interrupted_streak_ip not in alerts_by_ip
        assert "198.51.100.34" not in alerts_by_ip
        alert = alerts_by_ip[qualified_ip]
        assert alert["direccion_ip"] == qualified_ip
        assert alert["intentos"] == 3
        assert alert["estado"] == "ABIERTA"
        assert alert["gravedad"] == "MEDIA"
        assert alert["cuenta"] == "No identificada"
        assert alert["ubicacion"] == "No disponible"
        high_alert = alerts_by_ip["198.51.100.35"]
        assert high_alert["gravedad"] == "ALTA"
        assert high_alert["intentos"] == 10
        assert "private-account@example.test" not in alerts.text
        assert "incident-secret" not in operations.text
        assert "AUTH_LOGIN_SUCCESS" in operations.text
    finally:
        await db_session.rollback()
        await db_session.execute(
            text("DELETE FROM public.auditoria_cambio WHERE auditoria_cambio_id=:id"),
            {"id": audit_id},
        )
        await _delete_incident(db_session, incident_id)
        await _delete_incident(db_session, unrelated_incident_id)
        await _delete_logs(db_session, ids)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_filters_old_incidents_before_paging_and_keeps_pages_disjoint(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    prefix = f"SAFE25-PAGE-{uuid4().hex[:10]}"
    incident_ids = [uuid4() for _ in range(106)]
    now = datetime.now(UTC)
    old_at = now - timedelta(days=20)
    records = [
        {
            "id": incident_id,
            "code": f"{prefix}-{index:03}",
            "title": f"{prefix} incidencia {index:03}",
            "module": "identity",
            "state": "ABIERTA",
            "created": now - timedelta(seconds=index),
        }
        for index, incident_id in enumerate(incident_ids[:-1])
    ]
    records.append(
        {
            "id": incident_ids[-1],
            "code": f"{prefix}-OLD",
            "title": f"{prefix} incidencia antigua",
            "module": "billing",
            "state": "ABIERTA",
            "created": old_at,
        }
    )
    try:
        await db_session.execute(
            text(
                "INSERT INTO public.incidencia "
                "(incidencia_id,codigo,titulo,descripcion,modulo,estado,created_at) "
                "VALUES (:id,:code,:title,'Dato ficticio para paginación',:module,:state,:created)"
            ),
            records,
        )
        await db_session.commit()

        async with api_client(settings) as admin:
            await _login_admin(admin, email, secret)
            first = await admin.get(
                _OPERATIONS,
                params={"tab": "incidents", "q": prefix, "limit": 100},
            )
            second = await admin.get(
                _OPERATIONS,
                params={"tab": "incidents", "q": prefix, "limit": 100, "offset": 100},
            )
            filtered = await admin.get(
                _OPERATIONS,
                params={
                    "tab": "incidents",
                    "q": f"{prefix} incidencia antigua",
                    "status": "ABIERTA",
                    "secondary": "billing",
                    # La API interpreta las fechas en hora de Ecuador, no en UTC.
                    "date_from": old_at.astimezone(_ECUADOR).date().isoformat(),
                    "date_to": old_at.astimezone(_ECUADOR).date().isoformat(),
                },
            )

        assert first.status_code == 200, first.text
        assert second.status_code == 200, second.text
        first_body = first.json()
        second_body = second.json()
        first_ids = {item["id"] for item in first_body["incidents"]}
        second_ids = {item["id"] for item in second_body["incidents"]}
        assert first_body["total"] == second_body["total"] == 106
        assert len(first_ids) == 100
        assert len(second_ids) == 6
        assert first_ids.isdisjoint(second_ids)
        assert first_body["has_more"]["incidents"] is True
        assert second_body["has_more"]["incidents"] is False
        assert first_body["totals"]["incidents"] >= 106

        assert filtered.status_code == 200, filtered.text
        filtered_body = filtered.json()
        assert filtered_body["total"] == 1
        assert [item["id"] for item in filtered_body["incidents"]] == [str(incident_ids[-1])]
        assert filtered_body["incidents"][0]["modulo"] == "billing"
        assert filtered_body["incidents"][0]["estado"] == "ABIERTA"
    finally:
        await db_session.rollback()
        await db_session.execute(
            text("DELETE FROM public.incidencia WHERE incidencia_id=ANY(:ids)"),
            {"ids": incident_ids},
        )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_resolving_an_incident_requires_step_up_and_writes_one_audit(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    incident_id = uuid4()
    try:
        await db_session.execute(
            text(
                "INSERT INTO public.incidencia "
                "(incidencia_id,codigo,titulo,descripcion,modulo,estado) "
                "VALUES (:id,'ROADMAP-OPS-02','Incidencia de prueba',"
                "'Detalle de prueba','identity','ABIERTA')"
            ),
            {"id": incident_id},
        )
        await db_session.commit()

        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            headers = {"X-CSRF-Token": csrf}
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            no_step_up = await admin.post(
                f"{_OPERATIONS}/incidents/{incident_id}/resolve", headers=headers
            )
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            no_csrf = await admin.post(f"{_OPERATIONS}/incidents/{incident_id}/resolve")
            resolved = await admin.post(
                f"{_OPERATIONS}/incidents/{incident_id}/resolve", headers=headers
            )
            repeated = await admin.post(
                f"{_OPERATIONS}/incidents/{incident_id}/resolve", headers=headers
            )
            missing = await admin.post(
                f"{_OPERATIONS}/incidents/{uuid4()}/resolve", headers=headers
            )

        assert no_step_up.status_code == 403
        assert no_step_up.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"
        assert no_csrf.status_code == 403
        assert no_csrf.json()["error"]["code"] == "CSRF_TOKEN_MISSING"
        assert resolved.status_code == repeated.status_code == 200
        assert resolved.json()["estado"] == repeated.json()["estado"] == "RESUELTA"
        assert resolved.json()["resolved_at"]
        assert missing.status_code == 404
        state = (
            await db_session.execute(
                text("SELECT estado,resolved_at FROM public.incidencia WHERE incidencia_id=:id"),
                {"id": incident_id},
            )
        ).one()
        assert state.estado == "RESUELTA"
        assert state.resolved_at is not None
        audits = (
            await db_session.execute(
                text(
                    "SELECT accion,valores_anteriores,valores_nuevos,usuario_id "
                    "FROM public.auditoria_cambio WHERE registro_id=:id"
                ),
                {"id": incident_id},
            )
        ).all()
        assert len(audits) == 1
        assert audits[0].accion == "UPDATE"
        assert audits[0].usuario_id == admin_id
        assert audits[0].valores_anteriores["estado"] == "ABIERTA"
        assert audits[0].valores_nuevos["estado"] == "RESUELTA"
    finally:
        await _delete_incident(db_session, incident_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_audit_detail_and_export_hide_personal_contact_data_and_url_credentials(
    migrated_database: str, db_session: AsyncSession
) -> None:
    """SAFE-25: the detail drawer and the export read the same sanitized API rows."""
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    audit_id = uuid4()
    record_id = uuid4()
    incident_id = uuid4()
    prefix = f"SAFE25-PII-{uuid4().hex[:10]}"
    try:
        await db_session.execute(
            text(
                "INSERT INTO public.auditoria_cambio "
                "(auditoria_cambio_id,usuario_id,tabla_afectada,registro_id,accion,"
                "valores_anteriores,valores_nuevos) "
                "VALUES (:audit,:actor,'usuario',:record,'UPDATE',CAST(:before AS jsonb),"
                "CAST(:after AS jsonb))"
            ),
            {
                "audit": audit_id,
                "actor": admin_id,
                "record": record_id,
                "before": (
                    '{"telefono":"0991112233","ciudad":"Quito","correo_verificado":true,'
                    '"cedula":"0912345678"}'
                ),
                "after": (
                    '{"telefono":"0998887766","ciudad":"Cuenca","correo":"persona@example.test",'
                    '"correo_verificado":false,"direccion":"Av. Ficticia 123",'
                    '"perfil":{"celular":"0987654321"}}'
                ),
            },
        )
        await db_session.execute(
            text(
                "INSERT INTO public.incidencia "
                "(incidencia_id,codigo,codigo_error,titulo,descripcion,modulo,estado) "
                "VALUES (:id,:code,'OPS-DB','Conexión rechazada',"
                "'Fallo en postgresql://safe_app:db-clave-ficticia@db.example.test:5432/safe',"
                "'identity','ABIERTA')"
            ),
            {"id": incident_id, "code": prefix},
        )
        await db_session.commit()

        async with api_client(settings) as admin:
            await _login_admin(admin, email, secret)
            audits = await admin.get(
                _OPERATIONS, params={"tab": "audits", "q": str(record_id), "limit": 100}
            )
            incidents = await admin.get(
                _OPERATIONS, params={"tab": "incidents", "q": prefix, "limit": 100}
            )
            legacy = await admin.get(_OPERATIONS)

        assert audits.status_code == 200, audits.text
        assert incidents.status_code == 200, incidents.text
        assert legacy.status_code == 200, legacy.text
        row = next(item for item in audits.json()["audits"] if item["id"] == str(audit_id))
        assert row["valores_anteriores"] == {
            "telefono": "[dato personal]",
            "ciudad": "Quito",
            "correo_verificado": True,
            "cedula": "[dato personal]",
        }
        assert row["valores_nuevos"] == {
            "telefono": "[dato personal]",
            "ciudad": "Cuenca",
            "correo": "[dato personal]",
            "correo_verificado": False,
            "direccion": "[dato personal]",
            "perfil": {"celular": "[dato personal]"},
        }
        incident = incidents.json()["incidents"][0]
        assert incident["descripcion"] == ("Fallo en postgresql://***@db.example.test:5432/safe")
        for response in (audits, incidents, legacy):
            for private in (
                "0991112233",
                "0998887766",
                "0987654321",
                "0912345678",
                "persona@example.test",
                "Av. Ficticia 123",
                "db-clave-ficticia",
            ):
                assert private not in response.text
    finally:
        await db_session.rollback()
        await db_session.execute(
            text("DELETE FROM public.auditoria_cambio WHERE auditoria_cambio_id=:id"),
            {"id": audit_id},
        )
        await _delete_incident(db_session, incident_id)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_cursor_pages_keep_the_101st_open_incident_after_another_is_resolved(
    migrated_database: str, db_session: AsyncSession
) -> None:
    """SAFE-25: resolver una incidencia entre dos cargas no debe esconder la siguiente."""
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    prefix = f"SAFE25-CURSOR-{uuid4().hex[:10]}"
    incident_ids = [uuid4() for _ in range(101)]
    now = datetime.now(UTC)
    try:
        await db_session.execute(
            text(
                "INSERT INTO public.incidencia "
                "(incidencia_id,codigo,titulo,descripcion,modulo,estado,created_at) "
                "VALUES (:id,:code,:title,'Dato ficticio para cursor','identity','ABIERTA',"
                ":created)"
            ),
            [
                {
                    "id": incident_id,
                    "code": f"{prefix}-{index:03}",
                    "title": f"{prefix} incidencia {index:03}",
                    "created": now - timedelta(seconds=index),
                }
                for index, incident_id in enumerate(incident_ids)
            ],
        )
        await db_session.commit()
        params = {"tab": "incidents", "q": prefix, "status": "ABIERTA", "limit": 100}

        async with api_client(settings) as admin:
            await _login_admin(admin, email, secret)
            first = await admin.get(_OPERATIONS, params=params)
            assert first.status_code == 200, first.text
            # Otra sesión resuelve una de las primeras 100 antes de pedir la segunda página.
            await db_session.execute(
                text(
                    "UPDATE public.incidencia SET estado='RESUELTA',resolved_at=now() "
                    "WHERE incidencia_id=:id"
                ),
                {"id": incident_ids[10]},
            )
            await db_session.commit()
            second = await admin.get(
                _OPERATIONS, params={**params, "cursor": first.json()["next_cursor"]}
            )
            invalid = await admin.get(_OPERATIONS, params={**params, "cursor": "no-es-cursor"})

        assert second.status_code == 200, second.text
        first_body, second_body = first.json(), second.json()
        assert len(first_body["incidents"]) == 100
        assert first_body["has_more"]["incidents"] is True
        assert [item["id"] for item in second_body["incidents"]] == [str(incident_ids[100])]
        assert second_body["next_cursor"] is None
        assert second_body["has_more"]["incidents"] is False
        assert invalid.status_code == 400
    finally:
        await db_session.rollback()
        await db_session.execute(
            text("DELETE FROM public.incidencia WHERE incidencia_id=ANY(:ids)"),
            {"ids": incident_ids},
        )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)
