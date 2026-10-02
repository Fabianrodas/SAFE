"""Authenticated collaborator profile reads and self-service updates."""

import uuid

import pytest
from argon2 import PasswordHasher, Type
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client

_HASHER = PasswordHasher(type=Type.ID)
_PASSWORD = "Girasol-Azul-Rio-639!"  # noqa: S105 - isolated test credential
_PROFILE_PATH = "/api/v1/collaborators/me/profile"


async def _create_identity(
    session: AsyncSession, *, role_code: str, profile: bool = False
) -> tuple[uuid.UUID, str, uuid.UUID | None]:
    role_id = await session.scalar(
        text("SELECT rol_id FROM public.rol WHERE codigo=:role"), {"role": role_code}
    )
    email = f"profile-{uuid.uuid4()}@example.org"
    user_id = await session.scalar(
        text(
            "INSERT INTO public.usuario "
            "(rol_id,nombres,apellidos,correo,telefono,pais,ciudad,password_hash,"
            "correo_verificado,estado) "
            "VALUES (:role,'Ada','Lovelace',:email,'+593999111222','Ecuador','Quito',"
            ":password,true,'ACTIVO') RETURNING usuario_id"
        ),
        {"role": role_id, "email": email, "password": _HASHER.hash(_PASSWORD)},
    )
    application_id = None
    if profile:
        application_id = await session.scalar(
            text(
                "INSERT INTO public.postulacion_profesional "
                "(nombres,apellidos,correo,telefono,area_especializacion,especialidad_principal,"
                "descripcion_profesional,modalidad_atencion,acepta_validacion,acepta_terminos,"
                "estado,reviewed_at) "
                "VALUES ('Ada','Lovelace',:email,'+593999111222','Finanzas','Tributacion',"
                "'Perfil de prueba.',CAST('VIRTUAL' AS public.modalidad_atencion_enum),true,true,"
                "'APROBADA',now()) "
                "RETURNING postulacion_id"
            ),
            {"email": email},
        )
        await session.execute(
            text(
                "INSERT INTO public.colaborador "
                "(usuario_id,postulacion_id,area_especializacion,profesion,trabajo_actual,"
                "cv_url,descripcion_profesional,modalidad_atencion,pais_atencion,ciudad_atencion,"
                "zona_horaria,tarifa_referencial,anios_experiencia,visible_marketplace,estado) "
                "VALUES (:user,:application,'Finanzas','Contadora','Consultora','private/cv-key',"
                "'Perfil de prueba.','VIRTUAL','Ecuador','Quito','America/Guayaquil',75,8,true,"
                "'ACTIVO')"
            ),
            {"user": user_id, "application": application_id},
        )
    return user_id, email, application_id


async def _login(client, email: str) -> str:
    csrf_response = await client.get("/api/v1/security/csrf-token")
    assert csrf_response.status_code == 200
    csrf = csrf_response.json()["csrf_token"]
    response = await client.post(
        "/api/v1/auth/login",
        json={"correo": email, "password": _PASSWORD, "recordarme": False},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 200, response.text
    return client.cookies["safe_csrf"]


async def _cleanup(
    session: AsyncSession,
    *,
    user_ids: list[uuid.UUID],
    application_ids: list[uuid.UUID],
) -> None:
    for user_id in user_ids:
        await session.execute(
            text(
                "DELETE FROM public.pago p USING public.suscripcion s "
                "WHERE p.suscripcion_id=s.suscripcion_id AND s.usuario_id=:id"
            ),
            {"id": user_id},
        )
        await session.execute(
            text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
        )
        await session.execute(
            text("DELETE FROM public.sesion_usuario WHERE usuario_id=:id"), {"id": user_id}
        )
        await session.execute(
            text("DELETE FROM public.log_sistema WHERE usuario_id=:id"), {"id": user_id}
        )
        await session.execute(
            text("DELETE FROM public.auditoria_cambio WHERE usuario_id=:id OR registro_id=:id"),
            {"id": user_id},
        )
        await session.execute(
            text("DELETE FROM public.colaborador WHERE usuario_id=:id"), {"id": user_id}
        )
        await session.execute(
            text("DELETE FROM public.usuario WHERE usuario_id=:id"), {"id": user_id}
        )
    for application_id in application_ids:
        await session.execute(
            text("DELETE FROM public.postulacion_profesional WHERE postulacion_id=:id"),
            {"id": application_id},
        )
    await session.commit()


@pytest.mark.asyncio
async def test_profile_requires_session_and_collaborator_role(
    migrated_database: str, db_session: AsyncSession
) -> None:
    company_id, company_email, _ = await _create_identity(db_session, role_code="EMPRESA")
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )

    async with api_client(settings) as client:
        anonymous = await client.get(_PROFILE_PATH)
        assert anonymous.status_code == 401
        await _login(client, company_email)
        wrong_role = await client.get(_PROFILE_PATH)
        assert wrong_role.status_code == 403
        assert wrong_role.json()["error"]["code"] == "COLLABORATOR_REQUIRED"

    await _cleanup(db_session, user_ids=[company_id], application_ids=[])


@pytest.mark.asyncio
async def test_collaborator_without_an_approved_active_profile_cannot_read_profile(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email, _ = await _create_identity(db_session, role_code="COLABORADOR")
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )

    async with api_client(settings) as client:
        await _login(client, email)
        response = await client.get(_PROFILE_PATH)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "COLLABORATOR_PROFILE_UNAVAILABLE"
    await _cleanup(db_session, user_ids=[user_id], application_ids=[])


@pytest.mark.asyncio
async def test_profile_reads_only_authenticated_collaborator_fields(
    migrated_database: str, db_session: AsyncSession
) -> None:
    own_id, own_email, own_application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    other_id, _, other_application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )

    async with api_client(settings) as client:
        await _login(client, own_email)
        response = await client.get(_PROFILE_PATH)

    assert response.status_code == 200, response.text
    profile = response.json()
    assert profile["id"] != str(other_id)
    assert profile["nombres"] == "Ada"
    assert profile["correo"] == own_email
    assert profile["profesion"] == "Contadora"
    assert profile["cv_presente"] is True
    assert "visible_marketplace" not in profile
    assert "estado" not in profile
    assert "cv_url" not in profile
    assert profile["numero_licencia"] is None
    assert "archivo_credencial_url" not in profile
    await _cleanup(
        db_session,
        user_ids=[own_id, other_id],
        application_ids=[own_application_id, other_application_id],
    )


@pytest.mark.asyncio
async def test_profile_update_is_csrf_protected_and_persists_only_allowed_fields(
    migrated_database: str, db_session: AsyncSession
) -> None:
    own_id, own_email, own_application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    other_id, _, other_application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    update = {
        "nombres": "Ada María",
        "telefono": "+593 99 876 5432",
        "profesion": "Asesora financiera",
        "descripcion_profesional": "Acompaño a empresas familiares.",
        "tarifa_referencial": "92.50",
        "anios_experiencia": 9,
    }

    async with api_client(settings) as client:
        csrf = await _login(client, own_email)
        missing_csrf = await client.patch(_PROFILE_PATH, json=update)
        assert missing_csrf.status_code == 403
        response = await client.patch(
            _PROFILE_PATH,
            json=update,
            headers={"X-CSRF-Token": csrf},
        )

    assert response.status_code == 200, response.text
    assert response.json()["nombres"] == "Ada María"
    assert response.json()["correo"] == own_email
    stored = (
        (
            await db_session.execute(
                text(
                    "SELECT u.nombres,u.telefono,u.correo,c.profesion,c.descripcion_profesional,"
                    "c.tarifa_referencial,c.anios_experiencia "
                    "FROM public.usuario u JOIN public.colaborador c USING(usuario_id) "
                    "WHERE u.usuario_id=:id"
                ),
                {"id": own_id},
            )
        )
        .mappings()
        .one()
    )
    assert stored["nombres"] == "Ada María"
    assert stored["telefono"] == "+593 99 876 5432"
    assert stored["correo"] == own_email
    assert stored["profesion"] == "Asesora financiera"
    assert stored["descripcion_profesional"] == "Acompaño a empresas familiares."
    assert stored["tarifa_referencial"] == 92.50
    assert stored["anios_experiencia"] == 9
    untouched = await db_session.scalar(
        text("SELECT profesion FROM public.colaborador WHERE usuario_id=:id"), {"id": other_id}
    )
    assert untouched == "Contadora"
    await _cleanup(
        db_session,
        user_ids=[own_id, other_id],
        application_ids=[own_application_id, other_application_id],
    )


@pytest.mark.asyncio
async def test_profile_update_rejects_identity_and_approval_fields_without_mutation(
    migrated_database: str, db_session: AsyncSession
) -> None:
    own_id, own_email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    collaborator_id = await db_session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": own_id},
    )
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )

    async with api_client(settings) as client:
        csrf = await _login(client, own_email)
        for payload in (
            {"estado": "SUSPENDIDO"},
            {"visible_marketplace": True},
            {"colaborador_id": str(collaborator_id)},
            {"correo": "attacker@example.org"},
            {"approved_at": "2030-01-01T00:00:00Z"},
            {"cv_url": "https://attacker.example/cv.pdf"},
            {},
        ):
            response = await client.patch(
                _PROFILE_PATH,
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
            assert response.status_code == 422, (payload, response.text)

    stored = (
        (
            await db_session.execute(
                text(
                    "SELECT u.nombres,u.correo,c.estado,c.visible_marketplace,c.profesion "
                    "FROM public.usuario u JOIN public.colaborador c USING(usuario_id) "
                    "WHERE u.usuario_id=:id"
                ),
                {"id": own_id},
            )
        )
        .mappings()
        .one()
    )
    assert stored["nombres"] == "Ada"
    assert stored["correo"] == own_email
    assert stored["estado"] == "ACTIVO"
    assert stored["visible_marketplace"] is True
    assert stored["profesion"] == "Contadora"
    await _cleanup(db_session, user_ids=[own_id], application_ids=[application_id])


@pytest.mark.asyncio
async def test_profile_rejects_invalid_bounds_and_types_without_mutation(
    migrated_database: str, db_session: AsyncSession
) -> None:
    own_id, own_email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )
    invalid_payloads = (
        {"nombres": "   "},
        {"apellidos": None},
        {"telefono": "x" * 31},
        {"pais": "x" * 81},
        {"ciudad": "x" * 101},
        {"area_especializacion": "x" * 121},
        {"profesion": "x" * 121},
        {"trabajo_actual": "x" * 181},
        {"descripcion_profesional": "x" * 5001},
        {"modalidad_atencion": "REMOTO"},
        {"pais_atencion": "x" * 81},
        {"ciudad_atencion": "x" * 101},
        {"zona_horaria": "x" * 51},
        {"tarifa_referencial": "-0.01"},
        {"tarifa_referencial": "1.001"},
        {"tarifa_referencial": "1234567890123456789"},
        {"anios_experiencia": -1},
        {"anios_experiencia": 121},
        {"anios_experiencia": 1.5},
        {"nombres": None},
        {"profesion": None},
    )

    async with api_client(settings) as client:
        csrf = await _login(client, own_email)
        for payload in invalid_payloads:
            response = await client.patch(
                _PROFILE_PATH,
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
            assert response.status_code == 422, (payload, response.text)

    stored = (
        (
            await db_session.execute(
                text(
                    "SELECT u.nombres,u.apellidos,u.telefono,u.pais,u.ciudad,c.profesion,"
                    "c.tarifa_referencial,c.anios_experiencia FROM public.usuario u "
                    "JOIN public.colaborador c USING(usuario_id) WHERE u.usuario_id=:id"
                ),
                {"id": own_id},
            )
        )
        .mappings()
        .one()
    )
    assert stored["nombres"] == "Ada"
    assert stored["apellidos"] == "Lovelace"
    assert stored["telefono"] == "+593999111222"
    assert stored["pais"] == "Ecuador"
    assert stored["ciudad"] == "Quito"
    assert stored["profesion"] == "Contadora"
    assert stored["tarifa_referencial"] == 75
    assert stored["anios_experiencia"] == 8
    await _cleanup(db_session, user_ids=[own_id], application_ids=[application_id])


@pytest.mark.asyncio
async def test_profile_allows_clearing_optional_fields_and_ignores_unchanged_values(
    migrated_database: str, db_session: AsyncSession
) -> None:
    own_id, own_email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    await db_session.commit()
    settings = Settings(
        _env_file=None, database_url=migrated_database, cookie_secure_override=False
    )

    async with api_client(settings) as client:
        csrf = await _login(client, own_email)
        unchanged = await client.patch(
            _PROFILE_PATH,
            json={"nombres": "Ada", "profesion": "Contadora"},
            headers={"X-CSRF-Token": csrf},
        )
        cleared = await client.patch(
            _PROFILE_PATH,
            json={"telefono": None, "trabajo_actual": None, "tarifa_referencial": None},
            headers={"X-CSRF-Token": csrf},
        )

    assert unchanged.status_code == 200, unchanged.text
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["telefono"] is None
    assert cleared.json()["trabajo_actual"] is None
    assert cleared.json()["tarifa_referencial"] is None
    user_audits = await db_session.scalar(
        text(
            "SELECT count(*) FROM public.auditoria_cambio "
            "WHERE tabla_afectada='usuario' AND registro_id=:id"
        ),
        {"id": own_id},
    )
    collaborator_id = await db_session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"),
        {"id": own_id},
    )
    collaborator_audits = await db_session.scalar(
        text(
            "SELECT count(*) FROM public.auditoria_cambio "
            "WHERE tabla_afectada='colaborador' AND registro_id=:id"
        ),
        {"id": collaborator_id},
    )
    assert user_audits == 1
    assert collaborator_audits == 1
    await _cleanup(db_session, user_ids=[own_id], application_ids=[application_id])
