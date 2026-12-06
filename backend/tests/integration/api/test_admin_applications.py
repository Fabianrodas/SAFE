"""Admin review APIs keep application data and uploaded documents private."""

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.professional_applications.files import LocalPrivateObjectStorage
from tests.conftest import api_client
from tests.integration.api.test_admin_authorization import MFA_KEY, current_totp, seed_enabled_mfa
from tests.integration.api.test_auth_sessions import VALID_CREDENTIAL, cleanup_user, create_user
from tests.integration.api.test_collaborator_activation import (
    _cleanup as cleanup_application,
)
from tests.integration.api.test_collaborator_activation import (
    _create_application,
    _csrf_token,
)

_APPLICATIONS = "/api/v1/admin/applications"
_PRIVATE_PDF = b"%PDF-1.7\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n"


async def _admin(
    migrated_database: str, db_session: AsyncSession, email_sink: Path
) -> tuple[UUID, str, str, Settings]:
    user_id, email = await create_user(db_session, role_code="ADMIN")
    secret = await seed_enabled_mfa(db_session, user_id)
    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        cookie_secure_override=False,
        email_sink_dir=email_sink,
        mfa_encryption_key=MFA_KEY,
    )
    return user_id, email, secret, settings


async def _login(client, email: str, secret: str) -> str:
    csrf = await _csrf_token(client)
    response = await client.post(
        "/api/v1/auth/login",
        json={
            "correo": email,
            "password": VALID_CREDENTIAL,
            "recordarme": False,
            "mfa_code": current_totp(secret),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 200, response.text
    return response.cookies.get("safe_csrf", csrf)


@pytest.mark.asyncio
async def test_admin_application_list_detail_auth_and_locator_privacy(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    application_id, applicant_email = await _create_application(db_session)
    storage_key = await db_session.scalar(
        text("SELECT storage_key FROM public.postulacion_archivo WHERE postulacion_id=:id"),
        {"id": application_id},
    )
    admin_id, email, secret, settings = await _admin(migrated_database, db_session, tmp_path)
    await db_session.commit()
    try:
        async with api_client(settings) as anonymous:
            denied = await anonymous.get(_APPLICATIONS)
        assert denied.status_code == 401

        company_id, company_email = await create_user(db_session, role_code="EMPRESA")
        unprotected_admin_id, unprotected_admin_email = await create_user(
            db_session, role_code="ADMIN"
        )
        await db_session.commit()
        async with api_client(settings) as company:
            csrf = await _csrf_token(company)
            login = await company.post(
                "/api/v1/auth/login",
                json={"correo": company_email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied = await company.get(_APPLICATIONS)
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_REQUIRED"
        async with api_client(settings) as unprotected_admin:
            csrf = await _csrf_token(unprotected_admin)
            login = await unprotected_admin.post(
                "/api/v1/auth/login",
                json={
                    "correo": unprotected_admin_email,
                    "password": VALID_CREDENTIAL,
                    "recordarme": False,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied = await unprotected_admin.get(_APPLICATIONS)
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_MFA_REQUIRED"

        async with api_client(settings) as admin:
            csrf = await _login(admin, email, secret)
            listing = await admin.get(
                _APPLICATIONS,
                params={"q": applicant_email, "estado": "PENDIENTE", "page": 1, "page_size": 1},
            )
            detail = await admin.get(f"{_APPLICATIONS}/{application_id}")
            invalid_page = await admin.get(_APPLICATIONS, params={"page_size": 101})
        assert listing.status_code == 200, listing.text
        assert listing.json()["total"] == 1
        assert listing.json()["items"][0]["id"] == str(application_id)
        assert listing.json()["items"][0]["tiene_cv"] is True
        assert "storage_key" not in listing.text
        assert detail.status_code == 200, detail.text
        detail_payload = detail.json()
        assert detail_payload["correo"] == applicant_email
        assert detail_payload["estado"] == "PENDIENTE"
        assert detail_payload["archivos"][0]["descarga"].endswith("/CV")
        assert storage_key not in detail.text
        assert "cv_url" not in detail_payload
        assert "archivo_credencial_url" not in detail_payload
        assert invalid_page.status_code == 422
        assert csrf
    finally:
        await cleanup_application(db_session, application_id=application_id, actor_ids=[admin_id])
        if "company_id" in locals():
            await cleanup_user(db_session, company_id)
        if "unprotected_admin_id" in locals():
            await cleanup_user(db_session, unprotected_admin_id)


@pytest.mark.asyncio
async def test_admin_application_list_preserves_priority_and_supports_recent_order(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    oldest_pending_id, _ = await _create_application(db_session, include_cv=False)
    newest_approved_id, _ = await _create_application(db_session, include_cv=False)
    middle_pending_id, _ = await _create_application(db_session, include_cv=False)
    await db_session.execute(
        text(
            "UPDATE public.postulacion_profesional SET nombres='RecentOrderCase',"
            "estado=:state,created_at=:created "
            "WHERE postulacion_id=:id"
        ),
        [
            {
                "id": oldest_pending_id,
                "state": "PENDIENTE",
                "created": datetime(2026, 1, 1, tzinfo=UTC),
            },
            {
                "id": newest_approved_id,
                "state": "APROBADA",
                "created": datetime(2026, 1, 3, tzinfo=UTC),
            },
            {
                "id": middle_pending_id,
                "state": "PENDIENTE",
                "created": datetime(2026, 1, 2, tzinfo=UTC),
            },
        ],
    )
    admin_id, email, secret, settings = await _admin(migrated_database, db_session, tmp_path)
    await db_session.commit()
    try:
        async with api_client(settings) as admin:
            await _login(admin, email, secret)
            default_order = await admin.get(
                _APPLICATIONS,
                params={"page_size": 10, "q": "RecentOrderCase"},
            )
            recent_order = await admin.get(
                _APPLICATIONS,
                params={"page_size": 10, "q": "RecentOrderCase", "orden": "recientes"},
            )

        assert default_order.status_code == 200, default_order.text
        assert recent_order.status_code == 200, recent_order.text
        assert [row["id"] for row in default_order.json()["items"][:3]] == [
            str(oldest_pending_id),
            str(middle_pending_id),
            str(newest_approved_id),
        ]
        assert [row["id"] for row in recent_order.json()["items"][:3]] == [
            str(newest_approved_id),
            str(middle_pending_id),
            str(oldest_pending_id),
        ]
    finally:
        for application_id in (oldest_pending_id, newest_approved_id, middle_pending_id):
            await cleanup_application(
                db_session, application_id=application_id, actor_ids=[admin_id]
            )


@pytest.mark.asyncio
async def test_admin_application_file_download_is_private_bounded_and_scoped_to_application(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    application_id, _ = await _create_application(db_session)
    storage_key = f"applications/{application_id}/{uuid4()}"
    await db_session.execute(
        text(
            "UPDATE public.postulacion_archivo SET storage_key=:key,nombre_original='cv.pdf',"
            "size_bytes=:size,sha256=:sha WHERE postulacion_id=:id AND tipo='CV'"
        ),
        {
            "key": storage_key,
            "size": len(_PRIVATE_PDF),
            "sha": hashlib.sha256(_PRIVATE_PDF).hexdigest(),
            "id": application_id,
        },
    )
    admin_id, email, secret, settings = await _admin(migrated_database, db_session, tmp_path)
    await db_session.commit()
    storage = LocalPrivateObjectStorage(tmp_path / "private-files")
    await storage.put(
        storage_key, _PRIVATE_PDF, "application/pdf", hashlib.sha256(_PRIVATE_PDF).hexdigest()
    )

    def configure(app) -> None:
        app.state.professional_application_storage = storage

    try:
        async with api_client(settings) as anonymous:
            denied = await anonymous.get(f"{_APPLICATIONS}/{application_id}/files/CV")
        assert denied.status_code == 401
        async with api_client(settings, configure=configure) as client:
            csrf = await _login(client, email, secret)
            downloaded = await client.get(f"{_APPLICATIONS}/{application_id}/files/CV")
            missing = await client.get(f"{_APPLICATIONS}/{uuid4()}/files/CV")
            await storage.delete(storage_key)
            unavailable = await client.get(f"{_APPLICATIONS}/{application_id}/files/CV")
        assert downloaded.status_code == 200, downloaded.text
        assert downloaded.content == _PRIVATE_PDF
        assert downloaded.headers["content-type"].startswith("application/pdf")
        assert downloaded.headers["content-disposition"] == (
            "attachment; filename=\"cv.pdf\"; filename*=UTF-8''cv.pdf"
        )
        assert downloaded.headers["cache-control"] == "private, no-store"
        assert downloaded.headers["x-content-type-options"] == "nosniff"
        assert storage_key not in downloaded.text
        assert missing.status_code == 404
        assert unavailable.status_code == 503
        assert unavailable.json()["error"]["code"] == "PROFESSIONAL_APPLICATION_FILE_UNAVAILABLE"
        assert csrf
    finally:
        await cleanup_application(db_session, application_id=application_id, actor_ids=[admin_id])


@pytest.mark.asyncio
async def test_admin_approval_requires_step_up_and_manual_evidence_and_audits_reviewer(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    application_id, applicant_email = await _create_application(db_session)
    admin_id, email, secret, settings = await _admin(
        migrated_database, db_session, tmp_path / "mail"
    )
    await db_session.commit()
    evidence = "Registro público consultado; nombre y vigencia coinciden."
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email, secret)
            no_csrf = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={"estado": "APROBADA", "evidencia_revision": evidence},
            )
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            no_step_up = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={"estado": "APROBADA", "evidencia_revision": evidence},
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            forged = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={
                    "estado": "APROBADA",
                    "evidencia_revision": evidence,
                    "rol": "ADMIN",
                },
                headers={"X-CSRF-Token": csrf},
            )
            missing_evidence = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={"estado": "APROBADA"},
                headers={"X-CSRF-Token": csrf},
            )
            approved = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={"estado": "APROBADA", "evidencia_revision": evidence},
                headers={"X-CSRF-Token": csrf},
            )
            repeated = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={"estado": "RECHAZADA", "motivo_rechazo": "Revisión repetida."},
                headers={"X-CSRF-Token": csrf},
            )
        assert no_csrf.status_code == 403
        assert no_step_up.status_code == 403
        assert no_step_up.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"
        assert forged.status_code == 422
        assert missing_evidence.status_code == 422
        assert approved.status_code == 200, approved.text
        assert approved.json()["estado"] == "APROBADA"
        assert "token" not in approved.text.lower()
        assert repeated.status_code == 409
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.postulacion_profesional WHERE postulacion_id=:id"),
                {"id": application_id},
            )
            == "APROBADA"
        )
        user = (
            await db_session.execute(
                text(
                    "SELECT u.estado,c.estado AS profile_state FROM public.usuario u "
                    "JOIN public.colaborador c USING(usuario_id) WHERE c.postulacion_id=:id"
                ),
                {"id": application_id},
            )
        ).one()
        assert user.estado == "INACTIVO"
        assert user.profile_state == "INACTIVO"
        audit = (
            await db_session.execute(
                text(
                    "SELECT usuario_id,valores_nuevos FROM public.auditoria_cambio "
                    "WHERE tabla_afectada='postulacion_profesional' AND registro_id=:id "
                    "ORDER BY created_at DESC LIMIT 1"
                ),
                {"id": application_id},
            )
        ).one()
        assert audit.usuario_id == admin_id
        assert audit.valores_nuevos["evidencia_revision"] == evidence
        activation_messages = list((tmp_path / "mail").glob("*.json"))
        assert len(activation_messages) == 1
        assert (
            json.loads(activation_messages[0].read_text(encoding="utf-8"))["to"] == applicant_email
        )
    finally:
        await cleanup_application(db_session, application_id=application_id, actor_ids=[admin_id])


@pytest.mark.asyncio
async def test_admin_can_mark_review_and_reject_without_provisioning_portal_access(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    review_id, review_email = await _create_application(db_session)
    rejection_id, rejection_email = await _create_application(db_session)
    admin_id, email, secret, settings = await _admin(
        migrated_database, db_session, tmp_path / "mail"
    )
    await db_session.commit()
    reason = "La credencial no coincide con la fuente consultada."

    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email, secret)
            marked = await client.post(
                f"{_APPLICATIONS}/{review_id}/review",
                json={"estado": "EN_REVISION"},
                headers={"X-CSRF-Token": csrf},
            )
            missing_reason = await client.post(
                f"{_APPLICATIONS}/{rejection_id}/review",
                json={"estado": "RECHAZADA", "motivo_rechazo": "   "},
                headers={"X-CSRF-Token": csrf},
            )
            rejected = await client.post(
                f"{_APPLICATIONS}/{rejection_id}/review",
                json={"estado": "RECHAZADA", "motivo_rechazo": reason},
                headers={"X-CSRF-Token": csrf},
            )

        assert marked.status_code == 200, marked.text
        assert marked.json()["estado"] == "EN_REVISION"
        assert marked.json()["activation_delivery"] == "NOT_APPLICABLE"
        assert marked.json()["decision_notice_delivery"] == "NOT_APPLICABLE"
        assert missing_reason.status_code == 422
        assert rejected.status_code == 200, rejected.text
        assert rejected.json()["estado"] == "RECHAZADA"
        assert rejected.json()["activation_delivery"] == "NOT_APPLICABLE"
        assert rejected.json()["decision_notice_delivery"] == "LOCAL_SINK"

        for application_id, applicant_email, expected_status in (
            (review_id, review_email, "EN_REVISION"),
            (rejection_id, rejection_email, "RECHAZADA"),
        ):
            assert (
                await db_session.scalar(
                    text(
                        "SELECT estado FROM public.postulacion_profesional WHERE postulacion_id=:id"
                    ),
                    {"id": application_id},
                )
                == expected_status
            )
            assert (
                await db_session.scalar(
                    text("SELECT count(*) FROM public.usuario WHERE lower(correo)=:email"),
                    {"email": applicant_email},
                )
                == 0
            )

        audit = (
            (
                await db_session.execute(
                    text(
                        "SELECT registro_id,usuario_id,valores_nuevos FROM public.auditoria_cambio "
                        "WHERE tabla_afectada='postulacion_profesional' "
                        "AND registro_id=ANY(:ids) ORDER BY created_at,registro_id"
                    ),
                    {"ids": [review_id, rejection_id]},
                )
            )
            .mappings()
            .all()
        )
        assert len(audit) == 2
        assert all(row["usuario_id"] == admin_id for row in audit)
        rejected_audit = next(row for row in audit if row["registro_id"] == rejection_id)
        assert rejected_audit["valores_nuevos"]["motivo_rechazo"] == reason
        assert rejected_audit["valores_nuevos"]["evidencia_revision"] is None
        notices = list((tmp_path / "mail").glob("*.json"))
        assert len(notices) == 1
        notice = json.loads(notices[0].read_text(encoding="utf-8"))
        assert notice["to"] == rejection_email
        assert notice["subject"] == "Resultado de tu postulación a SAFE"
        assert reason in notice["notification"]
    finally:
        await cleanup_application(db_session, application_id=review_id, actor_ids=[admin_id])
        await cleanup_application(db_session, application_id=rejection_id, actor_ids=[])


@pytest.mark.asyncio
async def test_admin_resend_invalidates_old_activation_link_and_keeps_profile_pending(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    application_id, applicant_email = await _create_application(db_session)
    admin_id, admin_email, secret, settings = await _admin(
        migrated_database, db_session, tmp_path / "mail"
    )
    await db_session.commit()
    evidence = "Registro público consultado; nombre y vigencia coinciden."
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, admin_email, secret)
            approved = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={"estado": "APROBADA", "evidencia_revision": evidence},
                headers={"X-CSRF-Token": csrf},
            )
            assert approved.status_code == 200, approved.text
            assert approved.json()["activation_delivery"] == "LOCAL_SINK"

            detail = await client.get(f"{_APPLICATIONS}/{application_id}")
            assert detail.status_code == 200
            assert detail.json()["activation_pending"] is True

            resent = await client.post(
                f"{_APPLICATIONS}/{application_id}/activation/resend",
                headers={"X-CSRF-Token": csrf},
            )
            assert resent.status_code == 200, resent.text
            assert resent.json()["activation_delivery"] == "LOCAL_SINK"

        messages = sorted(
            (tmp_path / "mail").glob("*.json"), key=lambda path: path.stat().st_mtime_ns
        )
        activation_urls = [
            json.loads(path.read_text(encoding="utf-8"))["activation_url"] for path in messages
        ]
        assert len(activation_urls) == 2
        old_token = activation_urls[0].split("#token=", 1)[1]
        new_token = activation_urls[1].split("#token=", 1)[1]
        assert old_token != new_token

        token_states = (
            (
                await db_session.execute(
                    text(
                        "SELECT token_hash,used_at FROM public.token_usuario "
                        "WHERE token_hash=ANY(:hashes)"
                    ),
                    {
                        "hashes": [
                            hashlib.sha256(old_token.encode()).hexdigest(),
                            hashlib.sha256(new_token.encode()).hexdigest(),
                        ]
                    },
                )
            )
            .mappings()
            .all()
        )
        assert sum(row["used_at"] is not None for row in token_states) == 1
        assert sum(row["used_at"] is None for row in token_states) == 1
        assert len(token_states) == 2
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.usuario u "
                    "JOIN public.colaborador c USING(usuario_id) "
                    "WHERE lower(u.correo)=:email AND u.estado='INACTIVO' AND c.estado='INACTIVO'"
                ),
                {"email": applicant_email},
            )
            == 1
        )
    finally:
        await cleanup_application(db_session, application_id=application_id, actor_ids=[admin_id])


@pytest.mark.asyncio
async def test_activation_email_failure_rolls_back_application_account_and_audit(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    application_id, applicant_email = await _create_application(db_session)
    admin_id, email, secret, settings = await _admin(
        migrated_database, db_session, tmp_path / "unused-mail"
    )
    await db_session.commit()

    class FailingEmailAdapter:
        async def send_collaborator_activation(self, *, email: str, token: str) -> None:
            del email, token
            raise OSError("local delivery sink unavailable")

    def configure(app) -> None:
        app.state.email_adapter = FailingEmailAdapter()

    try:
        async with api_client(settings, configure=configure) as client:
            csrf = await _login(client, email, secret)
            response = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={
                    "estado": "APROBADA",
                    "evidencia_revision": "Registro público consultado; nombre coincide.",
                },
                headers={"X-CSRF-Token": csrf},
            )
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "COLLABORATOR_ACTIVATION_EMAIL_FAILED"
        assert (
            await db_session.scalar(
                text("SELECT estado FROM public.postulacion_profesional WHERE postulacion_id=:id"),
                {"id": application_id},
            )
            == "PENDIENTE"
        )
        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.usuario WHERE lower(correo)=:email"),
                {"email": applicant_email},
            )
            == 0
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.auditoria_cambio "
                    "WHERE tabla_afectada='postulacion_profesional' AND registro_id=:id"
                ),
                {"id": application_id},
            )
            == 0
        )
    finally:
        await cleanup_application(db_session, application_id=application_id, actor_ids=[admin_id])


@pytest.mark.asyncio
async def test_approval_transfers_private_files_and_keeps_availability_unconfirmed(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    application_id, _ = await _create_application(db_session)
    keys = {
        "CREDENCIAL": f"applications/{application_id}/{uuid4()}.pdf",
        "FOTO": f"applications/{application_id}/{uuid4()}.jpg",
    }
    for kind, key in keys.items():
        content = f"private {kind.lower()} test object".encode()
        content_type = "application/pdf" if kind == "CREDENCIAL" else "image/jpeg"
        await db_session.execute(
            text(
                "INSERT INTO public.postulacion_archivo "
                "(postulacion_id,tipo,storage_key,nombre_original,content_type,size_bytes,"
                "sha256,scan_status,scanner) "
                "VALUES (:id,:kind,:key,:name,:content_type,:size,:digest,'LIMPIO','CLAMAV')"
            ),
            {
                "id": application_id,
                "kind": kind,
                "key": key,
                "name": "credencial.pdf" if kind == "CREDENCIAL" else "foto.jpg",
                "content_type": content_type,
                "size": len(content),
                "digest": hashlib.sha256(content).hexdigest(),
            },
        )
    await db_session.execute(
        text(
            "UPDATE public.postulacion_profesional SET dias_disponibles=ARRAY[1,3]::smallint[],"
            "hora_inicio_referencial='09:00',hora_fin_referencial='12:00' "
            "WHERE postulacion_id=:id"
        ),
        {"id": application_id},
    )
    admin_id, email, secret, settings = await _admin(
        migrated_database, db_session, tmp_path / "mail"
    )
    await db_session.commit()
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email, secret)
            approved = await client.post(
                f"{_APPLICATIONS}/{application_id}/review",
                json={
                    "estado": "APROBADA",
                    "evidencia_revision": (
                        "Registro profesional contrastado con los documentos enviados."
                    ),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert approved.status_code == 200, approved.text

        row = (
            (
                await db_session.execute(
                    text(
                        "SELECT c.cv_url,c.archivo_credencial_url,c.foto_perfil_url,"
                        "c.cv_visible,c.estado_disponibilidad,c.visible_marketplace,"
                        "p.dias_disponibles,p.hora_inicio_referencial,p.hora_fin_referencial "
                        "FROM public.colaborador c JOIN public.postulacion_profesional p "
                        "USING(postulacion_id) WHERE p.postulacion_id=:id"
                    ),
                    {"id": application_id},
                )
            )
            .mappings()
            .one()
        )
        assert row["archivo_credencial_url"] == keys["CREDENCIAL"]
        assert row["foto_perfil_url"] == keys["FOTO"]
        assert row["cv_url"].startswith(f"applications/{application_id}/")
        assert row["cv_visible"] is False
        assert row["estado_disponibilidad"] == "NO_DISPONIBLE"
        assert row["visible_marketplace"] is False
        assert row["dias_disponibles"] == [1, 3]
        assert str(row["hora_inicio_referencial"])[:5] == "09:00"
        assert str(row["hora_fin_referencial"])[:5] == "12:00"
    finally:
        await cleanup_application(db_session, application_id=application_id, actor_ids=[admin_id])
