"""Review and single-use activation lifecycle for professional applications."""

import asyncio
import hashlib
import uuid
from datetime import UTC, datetime

import pytest
from argon2 import PasswordHasher, Type
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import BadRequestError, ConflictError, ForbiddenError, UnprocessableError
from app.modules.identity.activation import activate_collaborator_account
from app.modules.professional_applications.lifecycle import review_professional_application
from tests.conftest import api_client

_HASHER = PasswordHasher(type=Type.ID)
_ACTIVATION_PASSWORD = "Reloj-Menta-Cafe-382!"  # noqa: S105 - isolated test credential
_REVIEW_EVIDENCE = "Registro público consultado; nombre y vigencia coinciden."


async def _create_actor(session: AsyncSession, role_code: str) -> tuple[uuid.UUID, str]:
    role_id = await session.scalar(
        text("SELECT rol_id FROM public.rol WHERE codigo=:role"), {"role": role_code}
    )
    email = f"lifecycle-{uuid.uuid4()}@example.org"
    user_id = await session.scalar(
        text(
            "INSERT INTO public.usuario "
            "(rol_id,nombres,apellidos,correo,password_hash,correo_verificado,estado) "
            "VALUES (:role,'Eva','Prueba',:email,:password,true,'ACTIVO') RETURNING usuario_id"
        ),
        {"role": role_id, "email": email, "password": _HASHER.hash("Test-Password-639!")},
    )
    return user_id, email


async def _create_application(
    session: AsyncSession, *, email: str | None = None, include_cv: bool = True
) -> tuple[uuid.UUID, str]:
    applicant_email = email or f"applicant-{uuid.uuid4()}@example.org"
    application_id = await session.scalar(
        text(
            "INSERT INTO public.postulacion_profesional "
            "(nombres,apellidos,correo,telefono,area_especializacion,especialidad_principal,"
            "descripcion_profesional,modalidad_atencion,acepta_validacion,acepta_terminos) "
            "VALUES ('Ada','Lovelace',:email,'+593999111222','Contabilidad','Tributacion',"
            "'Asesoria a empresas.',CAST('VIRTUAL' AS public.modalidad_atencion_enum),true,true) "
            "RETURNING postulacion_id"
        ),
        {"email": applicant_email},
    )
    if include_cv:
        await session.execute(
            text(
                "INSERT INTO public.postulacion_archivo "
                "(postulacion_id,tipo,storage_key,nombre_original,content_type,size_bytes,"
                "sha256,scan_status,scanner) VALUES (:id,'CV',:key,'cv.pdf','application/pdf',"
                "32,:digest,'LIMPIO','CLAMAV')"
            ),
            {
                "id": application_id,
                "key": f"applications/{application_id}/{uuid.uuid4()}",
                "digest": hashlib.sha256(b"minimal test PDF bytes").hexdigest(),
            },
        )
    return application_id, applicant_email


async def _csrf_token(client) -> str:
    response = await client.get("/api/v1/security/csrf-token")
    assert response.status_code == 200
    return response.json()["csrf_token"]


async def _cleanup(
    session: AsyncSession,
    *,
    application_id: uuid.UUID,
    actor_ids: list[uuid.UUID],
) -> None:
    collaborator = (
        (
            await session.execute(
                text(
                    "SELECT colaborador_id,usuario_id FROM public.colaborador "
                    "WHERE postulacion_id=:id"
                ),
                {"id": application_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    created_user_ids = list(actor_ids)
    if collaborator is not None:
        collaborator_id = collaborator["colaborador_id"]
        created_user_ids.append(collaborator["usuario_id"])
    else:
        collaborator_id = None
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
        {"id": application_id},
    )
    if collaborator_id is not None:
        await session.execute(
            text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
            {"id": collaborator_id},
        )
        await session.execute(
            text("DELETE FROM public.colaborador WHERE colaborador_id=:id"),
            {"id": collaborator_id},
        )
    for user_id in created_user_ids:
        await session.execute(
            text("DELETE FROM public.log_sistema WHERE usuario_id=:id"), {"id": user_id}
        )
        await session.execute(
            text("DELETE FROM public.auditoria_cambio WHERE usuario_id=:id OR registro_id=:id"),
            {"id": user_id},
        )
        await session.execute(
            text("DELETE FROM public.usuario WHERE usuario_id=:id"), {"id": user_id}
        )
    await session.execute(
        text("DELETE FROM public.postulacion_profesional WHERE postulacion_id=:id"),
        {"id": application_id},
    )
    await session.commit()


@pytest.mark.asyncio
async def test_non_admin_cannot_approve_and_rejection_never_creates_portal_access(
    migrated_database: str, db_session: AsyncSession
) -> None:
    application_id, applicant_email = await _create_application(db_session)
    company_id, _ = await _create_actor(db_session, "EMPRESA")
    admin_id, _ = await _create_actor(db_session, "ADMIN")
    await db_session.commit()

    with pytest.raises(ForbiddenError) as forbidden:
        await review_professional_application(
            db_session,
            application_id,
            actor_id=company_id,
            target_status="APROBADA",
            reason=None,
            activation_ttl_minutes=1440,
        )
    assert forbidden.value.code == "ADMIN_REQUIRED"
    await db_session.rollback()

    in_review = await review_professional_application(
        db_session,
        application_id,
        actor_id=admin_id,
        target_status="EN_REVISION",
        reason=None,
        activation_ttl_minutes=1440,
    )
    await db_session.commit()
    assert in_review.estado == "EN_REVISION"
    assert in_review.activation is None

    result = await review_professional_application(
        db_session,
        application_id,
        actor_id=admin_id,
        target_status="RECHAZADA",
        reason="No se pudo validar la credencial.",
        activation_ttl_minutes=1440,
    )
    await db_session.commit()

    assert result.estado == "RECHAZADA"
    assert result.activation is None
    review_audits = (
        await db_session.execute(
            text(
                "SELECT usuario_id,accion FROM public.auditoria_cambio "
                "WHERE tabla_afectada='postulacion_profesional' AND registro_id=:id"
            ),
            {"id": application_id},
        )
    ).all()
    assert len(review_audits) == 2
    assert all(actor_id == admin_id and action == "UPDATE" for actor_id, action in review_audits)
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.usuario WHERE lower(correo)=:email"),
            {"email": applicant_email},
        )
        == 0
    )
    assert (
        await db_session.scalar(
            text("SELECT count(*) FROM public.colaborador WHERE postulacion_id=:id"),
            {"id": application_id},
        )
        == 0
    )

    with pytest.raises(ConflictError) as repeated:
        await review_professional_application(
            db_session,
            application_id,
            actor_id=admin_id,
            target_status="APROBADA",
            reason=None,
            activation_ttl_minutes=1440,
        )
    assert repeated.value.code == "APPLICATION_NOT_REVIEWABLE"
    await db_session.rollback()
    await _cleanup(db_session, application_id=application_id, actor_ids=[company_id, admin_id])


@pytest.mark.asyncio
async def test_approval_creates_inactive_private_account_then_activation_is_single_use(
    migrated_database: str, db_session: AsyncSession, tmp_path
) -> None:
    application_id, applicant_email = await _create_application(db_session)
    admin_id, _ = await _create_actor(db_session, "ADMIN")
    await db_session.commit()

    result = await review_professional_application(
        db_session,
        application_id,
        actor_id=admin_id,
        target_status="APROBADA",
        reason=None,
        activation_ttl_minutes=1440,
        review_evidence=_REVIEW_EVIDENCE,
    )
    await db_session.commit()
    assert result.estado == "APROBADA"
    assert result.activation is not None
    assert result.activation.email == applicant_email
    raw_token = result.activation.token
    assert len(raw_token) >= 40

    identity = (
        (
            await db_session.execute(
                text(
                    "SELECT u.usuario_id,u.estado,u.correo_verificado,r.codigo,t.token_hash,"
                    "t.expires_at,c.estado AS collaborator_state,c.visible_marketplace,"
                    "c.cv_visible "
                    "FROM public.usuario u JOIN public.rol r USING(rol_id) "
                    "JOIN public.token_usuario t USING(usuario_id) "
                    "JOIN public.colaborador c USING(usuario_id) "
                    "WHERE c.postulacion_id=:application_id AND t.tipo='ACTIVACION_COLABORADOR'"
                ),
                {"application_id": application_id},
            )
        )
        .mappings()
        .one()
    )
    assert identity["estado"] == "INACTIVO"
    assert identity["correo_verificado"] is False
    assert identity["codigo"] == "COLABORADOR"
    assert identity["token_hash"] == hashlib.sha256(raw_token.encode()).hexdigest()
    assert identity["expires_at"] > datetime.now(UTC)
    assert identity["collaborator_state"] == "INACTIVO"
    assert identity["visible_marketplace"] is False
    assert identity["cv_visible"] is False

    settings = Settings(
        _env_file=None,
        database_url=migrated_database,
        cookie_secure_override=False,
        email_sink_dir=tmp_path / "email-sink",
    )
    try:
        async with api_client(settings) as first_client, api_client(settings) as second_client:
            csrf = await _csrf_token(first_client)
            blocked_login = await first_client.post(
                "/api/v1/auth/login",
                json={"correo": applicant_email, "password": _ACTIVATION_PASSWORD},
                headers={"X-CSRF-Token": csrf},
            )
            assert blocked_login.status_code == 401
            missing_csrf = await first_client.post(
                "/api/v1/auth/activate-collaborator",
                json={"token": raw_token, "password": _ACTIVATION_PASSWORD},
            )
            assert missing_csrf.status_code == 403
            weak_password = await first_client.post(
                "/api/v1/auth/activate-collaborator",
                json={"token": raw_token, "password": "short"},
                headers={"X-CSRF-Token": csrf},
            )
            assert weak_password.status_code == 400
            forged_status = await first_client.post(
                "/api/v1/auth/activate-collaborator",
                json={"token": raw_token, "password": _ACTIVATION_PASSWORD, "estado": "APROBADA"},
                headers={"X-CSRF-Token": csrf},
            )
            assert forged_status.status_code == 422
            second_csrf = await _csrf_token(second_client)
            activation_results = await asyncio.gather(
                first_client.post(
                    "/api/v1/auth/activate-collaborator",
                    json={"token": raw_token, "password": _ACTIVATION_PASSWORD},
                    headers={"X-CSRF-Token": csrf},
                ),
                second_client.post(
                    "/api/v1/auth/activate-collaborator",
                    json={"token": raw_token, "password": _ACTIVATION_PASSWORD},
                    headers={"X-CSRF-Token": second_csrf},
                ),
            )
            assert sorted(response.status_code for response in activation_results) == [204, 400]
            winner_client = (
                first_client if activation_results[0].status_code == 204 else second_client
            )
            successful_activation = next(
                response for response in activation_results if response.status_code == 204
            )
            assert successful_activation.headers.get("set-cookie") is None

            login_csrf = await _csrf_token(winner_client)
            login = await winner_client.post(
                "/api/v1/auth/login",
                json={"correo": applicant_email, "password": _ACTIVATION_PASSWORD},
                headers={"X-CSRF-Token": login_csrf},
            )
            assert login.status_code == 200, login.text
            assert login.json()["user"]["role"] == "COLABORADOR"
            assert login.json()["user"]["profile_state"] == "ACTIVO"
    finally:
        await _cleanup(db_session, application_id=application_id, actor_ids=[admin_id])


@pytest.mark.asyncio
async def test_approval_requires_and_audits_human_credential_review_evidence(
    migrated_database: str, db_session: AsyncSession
) -> None:
    application_id, _ = await _create_application(db_session)
    admin_id, _ = await _create_actor(db_session, "ADMIN")
    await db_session.commit()
    evidence = "Registro público consultado; nombre y vigencia coinciden."
    try:
        with pytest.raises(UnprocessableError) as missing_evidence:
            await review_professional_application(
                db_session,
                application_id,
                actor_id=admin_id,
                target_status="APROBADA",
                reason=None,
                activation_ttl_minutes=1440,
                review_evidence=None,
            )
        assert missing_evidence.value.code == "APPLICATION_REVIEW_EVIDENCE_REQUIRED"
        await db_session.rollback()

        result = await review_professional_application(
            db_session,
            application_id,
            actor_id=admin_id,
            target_status="APROBADA",
            reason=None,
            activation_ttl_minutes=1440,
            review_evidence=evidence,
        )
        await db_session.commit()
        assert result.estado == "APROBADA"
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
    finally:
        await _cleanup(db_session, application_id=application_id, actor_ids=[admin_id])


@pytest.mark.asyncio
async def test_approval_rejects_incomplete_profile_and_existing_other_role_email(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, _ = await _create_actor(db_session, "ADMIN")
    incomplete_id, _ = await _create_application(db_session, include_cv=False)
    duplicate_id, _ = await _create_application(db_session)
    existing_user_id, duplicate_email = await _create_actor(db_session, "EMPRESA")
    await db_session.execute(
        text("UPDATE public.postulacion_profesional SET correo=:email WHERE postulacion_id=:id"),
        {"email": duplicate_email, "id": duplicate_id},
    )
    await db_session.commit()

    with pytest.raises(UnprocessableError) as incomplete:
        await review_professional_application(
            db_session,
            incomplete_id,
            actor_id=admin_id,
            target_status="APROBADA",
            reason=None,
            activation_ttl_minutes=1440,
            review_evidence=_REVIEW_EVIDENCE,
        )
    assert incomplete.value.code == "APPLICATION_INCOMPLETE"
    await db_session.rollback()

    with pytest.raises(ConflictError) as duplicate_email_error:
        await review_professional_application(
            db_session,
            duplicate_id,
            actor_id=admin_id,
            target_status="APROBADA",
            reason=None,
            activation_ttl_minutes=1440,
            review_evidence=_REVIEW_EVIDENCE,
        )
    assert duplicate_email_error.value.code == "EMAIL_ALREADY_REGISTERED"
    await db_session.rollback()
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.postulacion_profesional WHERE postulacion_id=:id"),
            {"id": incomplete_id},
        )
        == "PENDIENTE"
    )
    assert (
        await db_session.scalar(
            text("SELECT estado FROM public.postulacion_profesional WHERE postulacion_id=:id"),
            {"id": duplicate_id},
        )
        == "PENDIENTE"
    )
    await _cleanup(db_session, application_id=incomplete_id, actor_ids=[])
    await _cleanup(db_session, application_id=duplicate_id, actor_ids=[admin_id, existing_user_id])


@pytest.mark.asyncio
async def test_expired_activation_does_not_verify_or_enable_account(
    migrated_database: str, db_session: AsyncSession
) -> None:
    application_id, _ = await _create_application(db_session)
    admin_id, _ = await _create_actor(db_session, "ADMIN")
    await db_session.commit()
    result = await review_professional_application(
        db_session,
        application_id,
        actor_id=admin_id,
        target_status="APROBADA",
        reason=None,
        activation_ttl_minutes=1440,
        review_evidence=_REVIEW_EVIDENCE,
    )
    await db_session.commit()
    assert result.activation is not None
    await db_session.execute(
        text(
            "UPDATE public.token_usuario SET created_at=now()-interval '2 hours',"
            "expires_at=now()-interval '1 minute' "
            "WHERE token_hash=:hash"
        ),
        {"hash": hashlib.sha256(result.activation.token.encode()).hexdigest()},
    )
    await db_session.commit()

    with pytest.raises(BadRequestError) as invalid:
        await activate_collaborator_account(
            db_session, token=result.activation.token, password=_ACTIVATION_PASSWORD
        )
    assert invalid.value.code == "COLLABORATOR_ACTIVATION_TOKEN_INVALID"
    await db_session.rollback()
    row = (
        (
            await db_session.execute(
                text(
                    "SELECT u.estado,u.correo_verificado,c.estado AS collaborator_state "
                    "FROM public.usuario u JOIN public.colaborador c USING(usuario_id) "
                    "WHERE c.postulacion_id=:id"
                ),
                {"id": application_id},
            )
        )
        .mappings()
        .one()
    )
    assert row == {
        "estado": "INACTIVO",
        "correo_verificado": False,
        "collaborator_state": "INACTIVO",
    }
    await _cleanup(db_session, application_id=application_id, actor_ids=[admin_id])
