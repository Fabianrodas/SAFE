"""PROD-13 / D11: solicitudes de eliminación de cuenta revisables.

Eliminar cuenta no borra datos: crea una solicitud auditada que un Admin con
step-up resuelve. La cuenta sigue activa mientras la solicitud está pendiente.
"""

import asyncio
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_admin_user_management import _admin_session, _login_admin
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_ME = "/api/v1/account/deletion-request"
_CANCEL = f"{_ME}/cancel"
_ADMIN = "/api/v1/admin/deletion-requests"


async def _cleanup(session: AsyncSession, *user_ids: UUID | None) -> None:
    ids = [user_id for user_id in user_ids if user_id is not None]
    if ids:
        await session.execute(
            text(
                "DELETE FROM public.solicitud_eliminacion_cuenta "
                "WHERE usuario_id = ANY(:ids) OR resuelto_por = ANY(:ids)"
            ),
            {"ids": ids},
        )
        application_ids = (
            (
                await session.execute(
                    text(
                        "SELECT postulacion_id FROM public.colaborador WHERE usuario_id=ANY(:ids)"
                    ),
                    {"ids": ids},
                )
            )
            .scalars()
            .all()
        )
        await session.execute(
            text("DELETE FROM public.colaborador WHERE usuario_id=ANY(:ids)"), {"ids": ids}
        )
        if application_ids:
            await session.execute(
                text("DELETE FROM public.postulacion_profesional WHERE postulacion_id=ANY(:ids)"),
                {"ids": application_ids},
            )
        await session.commit()
    for user_id in ids:
        await cleanup_user(session, user_id)


async def _login(client, email: str) -> str:
    csrf = await csrf_token(client)
    response = await client.post(
        "/api/v1/auth/login",
        json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 200, response.text
    return response.cookies.get("safe_csrf", csrf)


def _settings(url: str) -> Settings:
    return Settings(_env_file=None, database_url=url, cookie_secure_override=False)


async def _create_active_collaborator_profile(
    session: AsyncSession, user_id: UUID, email: str
) -> UUID:
    application_id = await session.scalar(
        text(
            "INSERT INTO public.postulacion_profesional "
            "(nombres,apellidos,correo,telefono,area_especializacion,especialidad_principal,"
            "descripcion_profesional,modalidad_atencion,acepta_validacion,acepta_terminos,"
            "estado,reviewed_at) VALUES ('Eva','Prueba',:email,'+593999111222','Finanzas',"
            "'Contabilidad','Perfil para prueba de eliminación.',"
            "CAST('VIRTUAL' AS public.modalidad_atencion_enum),true,true,'APROBADA',now()) "
            "RETURNING postulacion_id"
        ),
        {"email": email},
    )
    collaborator_id = await session.scalar(
        text(
            "INSERT INTO public.colaborador "
            "(usuario_id,postulacion_id,area_especializacion,profesion,cv_url,"
            "descripcion_profesional,modalidad_atencion,tarifa_referencial,"
            "estado_disponibilidad,visible_marketplace,estado) "
            "VALUES (:user,:application,'Finanzas','Consultora','private/cv-key',"
            "'Perfil para prueba de eliminación.',"
            "CAST('VIRTUAL' AS public.modalidad_atencion_enum),75,'DISPONIBLE',true,'ACTIVO') "
            "RETURNING colaborador_id"
        ),
        {"user": user_id, "application": application_id},
    )
    await session.commit()
    return collaborator_id


async def _step_up(session: AsyncSession, admin_id: UUID) -> None:
    await session.execute(
        text("UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"),
        {"id": admin_id},
    )
    await session.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize("role_code", ["EMPRESA", "COLABORADOR"])
async def test_owner_creates_reads_and_cancels_a_request_without_losing_access(
    migrated_database: str, db_session: AsyncSession, role_code: str
) -> None:
    user_id, email = await create_user(db_session, role_code=role_code)
    try:
        async with api_client(_settings(migrated_database)) as client:
            csrf = await _login(client, email)
            empty = await client.get(_ME)
            assert empty.status_code == 200, empty.text
            assert empty.json() == {"solicitud": None}

            created = await client.post(
                _ME,
                json={"confirmacion": "ELIMINAR", "motivo": "  Ya no uso la plataforma  "},
                headers={"X-CSRF-Token": csrf},
            )
            assert created.status_code == 201, created.text
            body = created.json()["solicitud"]
            assert body["estado"] == "PENDIENTE"
            assert body["motivo"] == "Ya no uso la plataforma"
            assert body["resuelto_en"] is None
            assert set(body) == {
                "id",
                "estado",
                "motivo",
                "creado_en",
                "resuelto_en",
                "nota_resolucion",
            }

            repeated = await client.post(
                _ME, json={"confirmacion": "ELIMINAR"}, headers={"X-CSRF-Token": csrf}
            )
            assert repeated.status_code == 200
            assert repeated.json()["solicitud"]["id"] == body["id"]

            # La cuenta sigue activa: la sesión continúa funcionando.
            me = await client.get("/api/v1/auth/me")
            assert me.status_code == 200
            read = await client.get(_ME)
            assert read.json()["solicitud"]["id"] == body["id"]

            cancelled = await client.post(_CANCEL, headers={"X-CSRF-Token": csrf})
            assert cancelled.status_code == 200, cancelled.text
            assert cancelled.json()["solicitud"]["estado"] == "CANCELADA"
            assert cancelled.json()["solicitud"]["resuelto_en"] is not None

            again = await client.post(_CANCEL, headers={"X-CSRF-Token": csrf})
            assert again.status_code == 409
            assert again.json()["error"]["code"] == "DELETION_REQUEST_NOT_PENDING"

            renewed = await client.post(
                _ME, json={"confirmacion": "ELIMINAR"}, headers={"X-CSRF-Token": csrf}
            )
            assert renewed.status_code == 201
            assert renewed.json()["solicitud"]["id"] != body["id"]

        rows = (
            (
                await db_session.execute(
                    text(
                        "SELECT estado FROM public.solicitud_eliminacion_cuenta "
                        "WHERE usuario_id=:id ORDER BY creado_en"
                    ),
                    {"id": user_id},
                )
            )
            .scalars()
            .all()
        )
        assert rows == ["CANCELADA", "PENDIENTE"]
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.usuario WHERE usuario_id=:id"), {"id": user_id}
            )
            == "ACTIVO"
        )
        audits = (
            (
                await db_session.execute(
                    text(
                        "SELECT accion FROM public.auditoria_cambio "
                        "WHERE tabla_afectada='solicitud_eliminacion_cuenta' AND usuario_id=:id "
                        "ORDER BY created_at"
                    ),
                    {"id": user_id},
                )
            )
            .scalars()
            .all()
        )
        assert audits == ["INSERT", "UPDATE", "INSERT"]
    finally:
        await _cleanup(db_session, user_id)


@pytest.mark.asyncio
async def test_request_validation_auth_csrf_and_admin_role_are_enforced(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    admin_id, admin_settings, credentials = await _admin_session(migrated_database, db_session)
    try:
        async with api_client(_settings(migrated_database)) as anonymous:
            assert (await anonymous.get(_ME)).status_code == 401
            csrf = await csrf_token(anonymous)
            response = await anonymous.post(
                _ME, json={"confirmacion": "ELIMINAR"}, headers={"X-CSRF-Token": csrf}
            )
            assert response.status_code == 401

        async with api_client(_settings(migrated_database)) as client:
            csrf = await _login(client, email)
            no_csrf = await client.post(_ME, json={"confirmacion": "ELIMINAR"})
            assert no_csrf.status_code == 403
            for payload in (
                {"confirmacion": "eliminar"},
                {},
                {"confirmacion": "ELIMINAR", "motivo": "x" * 501},
                {"confirmacion": "ELIMINAR", "estado": "ATENDIDA"},
                {"confirmacion": "ELIMINAR", "usuario_id": str(admin_id)},
            ):
                rejected = await client.post(_ME, json=payload, headers={"X-CSRF-Token": csrf})
                assert rejected.status_code == 422, (payload, rejected.text)
            nothing = await client.post(_CANCEL, headers={"X-CSRF-Token": csrf})
            assert nothing.status_code == 409

        admin_email, secret = credentials.split("|", maxsplit=1)
        async with api_client(admin_settings) as admin:
            csrf = await _login_admin(admin, admin_email, secret)
            forbidden = await admin.post(
                _ME, json={"confirmacion": "ELIMINAR"}, headers={"X-CSRF-Token": csrf}
            )
            assert forbidden.status_code == 403
            assert forbidden.json()["error"]["code"] == "DELETION_REQUEST_ROLE_FORBIDDEN"

        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.solicitud_eliminacion_cuenta "
                    "WHERE usuario_id IN (:u,:a)"
                ),
                {"u": user_id, "a": admin_id},
            )
            == 0
        )
    finally:
        await _cleanup(db_session, user_id, admin_id)


@pytest.mark.asyncio
async def test_concurrent_requests_create_a_single_pending_row(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    try:
        async with api_client(_settings(migrated_database)) as client:
            csrf = await _login(client, email)
            responses = await asyncio.gather(
                *[
                    client.post(
                        _ME, json={"confirmacion": "ELIMINAR"}, headers={"X-CSRF-Token": csrf}
                    )
                    for _ in range(5)
                ]
            )
        assert sorted(r.status_code for r in responses) == [200, 200, 200, 200, 201]
        assert len({r.json()["solicitud"]["id"] for r in responses}) == 1
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.solicitud_eliminacion_cuenta "
                    "WHERE usuario_id=:id AND estado='PENDIENTE'"
                ),
                {"id": user_id},
            )
            == 1
        )
    finally:
        await _cleanup(db_session, user_id)


@pytest.mark.asyncio
async def test_admin_lists_and_resolves_requests_with_step_up_without_deleting_data(
    migrated_database: str, db_session: AsyncSession
) -> None:
    attended_id, attended_email = await create_user(db_session, role_code="COLABORADOR")
    rejected_id, rejected_email = await create_user(db_session, role_code="EMPRESA")
    collaborator_id = await _create_active_collaborator_profile(
        db_session, attended_id, attended_email
    )
    admin_id, admin_settings, credentials = await _admin_session(migrated_database, db_session)
    try:
        request_ids: dict[UUID, str] = {}
        for target_id, target_email in (
            (attended_id, attended_email),
            (rejected_id, rejected_email),
        ):
            async with api_client(_settings(migrated_database)) as owner:
                csrf = await _login(owner, target_email)
                created = await owner.post(
                    _ME,
                    json={"confirmacion": "ELIMINAR", "motivo": "Cierre"},
                    headers={"X-CSRF-Token": csrf},
                )
                assert created.status_code == 201
                request_ids[target_id] = created.json()["solicitud"]["id"]

        async with api_client(_settings(migrated_database)) as company:
            csrf = await _login(company, attended_email)
            denied = await company.get(_ADMIN)
            assert denied.status_code == 403

        admin_email, secret = credentials.split("|", maxsplit=1)
        async with api_client(admin_settings) as admin:
            csrf = await _login_admin(admin, admin_email, secret)
            listing = await admin.get(_ADMIN, params={"estado": "PENDIENTE", "q": attended_email})
            assert listing.status_code == 200, listing.text
            page = listing.json()
            assert page["total"] == 1
            item = page["items"][0]
            assert item["id"] == request_ids[attended_id]
            assert item["usuario"]["correo"] == attended_email
            assert item["usuario"]["rol"] == "COLABORADOR"
            assert item["estado"] == "PENDIENTE"
            assert "password_hash" not in str(page)
            assert (await admin.get(_ADMIN, params={"page_size": 101})).status_code == 422

            resolve_url = f"{_ADMIN}/{request_ids[attended_id]}/resolve"
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            no_step_up = await admin.post(
                resolve_url,
                json={"decision": "ATENDIDA", "nota": "Verificado con el titular"},
                headers={"X-CSRF-Token": csrf},
            )
            assert no_step_up.status_code == 403

            await _step_up(db_session, admin_id)
            for payload in (
                {"decision": "ATENDIDA"},
                {"decision": "ATENDIDA", "nota": "   "},
                {"decision": "BORRAR", "nota": "x"},
                {"decision": "ATENDIDA", "nota": "x" * 501},
            ):
                invalid = await admin.post(
                    resolve_url, json=payload, headers={"X-CSRF-Token": csrf}
                )
                assert invalid.status_code == 422, (payload, invalid.text)

            attended = await admin.post(
                resolve_url,
                json={"decision": "ATENDIDA", "nota": "Verificado con el titular"},
                headers={"X-CSRF-Token": csrf},
            )
            assert attended.status_code == 200, attended.text
            assert attended.json()["estado"] == "ATENDIDA"
            assert attended.json()["nota_resolucion"] == "Verificado con el titular"

            repeated = await admin.post(
                resolve_url,
                json={"decision": "RECHAZADA", "nota": "Retención legal"},
                headers={"X-CSRF-Token": csrf},
            )
            assert repeated.status_code == 409
            assert repeated.json()["error"]["code"] == "DELETION_REQUEST_NOT_PENDING"

            rejected = await admin.post(
                f"{_ADMIN}/{request_ids[rejected_id]}/resolve",
                json={"decision": "RECHAZADA", "nota": "Retención legal vigente"},
                headers={"X-CSRF-Token": csrf},
            )
            assert rejected.status_code == 200, rejected.text
            assert rejected.json()["estado"] == "RECHAZADA"

            missing = await admin.post(
                f"{_ADMIN}/00000000-0000-4000-8000-000000000000/resolve",
                json={"decision": "RECHAZADA", "nota": "x"},
                headers={"X-CSRF-Token": csrf},
            )
            assert missing.status_code == 404

        states = dict(
            (
                await db_session.execute(
                    text(
                        "SELECT usuario_id, estado FROM public.usuario "
                        "WHERE usuario_id IN (:a,:r) AND deleted_at IS NULL"
                    ),
                    {"a": attended_id, "r": rejected_id},
                )
            ).all()
        )
        # ATENDIDA inactiva la cuenta; ninguna fila se borra.
        assert states == {attended_id: "INACTIVO", rejected_id: "ACTIVO"}
        open_sessions = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.sesion_usuario "
                "WHERE usuario_id=:id AND revocada=false AND fecha_cierre IS NULL"
            ),
            {"id": attended_id},
        )
        assert open_sessions == 0
        collaborator_state = (
            await db_session.execute(
                text(
                    "SELECT estado,estado_disponibilidad,visible_marketplace "
                    "FROM public.colaborador WHERE colaborador_id=:id"
                ),
                {"id": collaborator_id},
            )
        ).one()
        assert collaborator_state == ("INACTIVO", "NO_DISPONIBLE", False)
        collaborator_audit = (
            await db_session.execute(
                text(
                    "SELECT accion,valores_anteriores->>'estado' AS previous_state,"
                    "valores_nuevos->>'estado' AS next_state FROM public.auditoria_cambio "
                    "WHERE tabla_afectada='colaborador' AND registro_id=:id"
                ),
                {"id": collaborator_id},
            )
        ).one()
        assert collaborator_audit == ("UPDATE", "ACTIVO", "INACTIVO")
        resolution = (
            await db_session.execute(
                text(
                    "SELECT resuelto_por, resuelto_en IS NOT NULL AS resolved "
                    "FROM public.solicitud_eliminacion_cuenta WHERE solicitud_id=:id"
                ),
                {"id": request_ids[attended_id]},
            )
        ).one()
        assert resolution.resuelto_por == admin_id and resolution.resolved
        audit_actors = (
            (
                await db_session.execute(
                    text(
                        "SELECT tabla_afectada FROM public.auditoria_cambio "
                        "WHERE usuario_id=:admin AND registro_id IN (:a,:req) "
                        "ORDER BY tabla_afectada"
                    ),
                    {"admin": admin_id, "a": attended_id, "req": UUID(request_ids[attended_id])},
                )
            )
            .scalars()
            .all()
        )
        assert audit_actors == ["solicitud_eliminacion_cuenta", "usuario"]

        async with api_client(_settings(migrated_database)) as owner:
            csrf = await csrf_token(owner)
            blocked = await owner.post(
                "/api/v1/auth/login",
                json={"correo": attended_email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert blocked.status_code == 401
        async with api_client(_settings(migrated_database)) as owner:
            await _login(owner, rejected_email)
            status_view = await owner.get(_ME)
            assert status_view.json()["solicitud"]["estado"] == "RECHAZADA"
            assert status_view.json()["solicitud"]["nota_resolucion"] == "Retención legal vigente"
    finally:
        await _cleanup(db_session, attended_id, rejected_id, admin_id)
