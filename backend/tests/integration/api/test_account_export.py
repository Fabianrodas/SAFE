"""PROD-13: exportación propia de los datos de la cuenta (Empresa y Colaborador)."""

import json
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.modules.exports.response_schemas import AccountExportResponse
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_admin_user_management import _admin_session, _login_admin
from tests.integration.api.test_auth_sessions import cleanup_user, csrf_token
from tests.integration.api.test_collaborator_profile import _cleanup as _cleanup_profile
from tests.integration.api.test_collaborator_profile import _create_identity
from tests.integration.api.test_collaborator_profile import _login as _login_collaborator
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_drafts import _register_company

_EXPORT = "/api/v1/account/export"
_FORBIDDEN_KEYS = {
    "password_hash",
    "mfa_secret_enc",
    "mfa_last_used_step",
    "token_hash",
    "admin_step_up_at",
    "create_payload_hash",
}


def _settings(url: str) -> Settings:
    return Settings(_env_file=None, database_url=url, cookie_secure_override=False)


def _all_keys(value: object) -> set[str]:
    if isinstance(value, dict):
        keys = set(value)
        for child in value.values():
            keys |= _all_keys(child)
        return keys
    if isinstance(value, list):
        keys: set[str] = set()
        for child in value:
            keys |= _all_keys(child)
        return keys
    return set()


@pytest.mark.asyncio
async def test_company_owner_exports_own_account_data_without_secrets(
    migrated_database: str, db_session: AsyncSession
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    company_id: str | None = None
    other_company_id: str | None = None
    try:
        async with api_client(_settings(migrated_database)) as other:
            other_company_id, _ = await _register_company(db_session, other, other_email)
        async with api_client(_settings(migrated_database)) as client:
            company_id, csrf = await _register_company(db_session, client, owner_email)
            created = await client.post(
                "/api/v1/account/deletion-request",
                json={"confirmacion": "ELIMINAR", "motivo": "Exportar antes"},
                headers={"X-CSRF-Token": csrf},
            )
            assert created.status_code == 201
            response = await client.get(_EXPORT)

        assert response.status_code == 200, response.text
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["content-type"].startswith("application/json")
        assert response.headers["content-disposition"].startswith(
            'attachment; filename="safe-cuenta-'
        )
        payload = json.loads(response.content)
        AccountExportResponse.model_validate(payload)
        assert payload["formato"] == "safe-account-export/v1"
        assert payload["cuenta"]["correo"] == owner_email
        assert payload["cuenta"]["rol"] == "EMPRESA"
        assert payload["preferencias"] is None or "modo_guiado" in payload["preferencias"]
        assert [item["id"] for item in payload["empresas"]] == [company_id]
        assert payload["empresas"][0]["representante_legal"]["cedula"]
        assert payload["colaborador"] is None
        assert payload["solicitudes_eliminacion"][0]["motivo"] == "Exportar antes"
        assert payload["sesiones"] and "direccion_ip" in payload["sesiones"][0]
        assert isinstance(payload["aceptaciones_legales"], list)
        assert not (_all_keys(payload) & _FORBIDDEN_KEYS)
        serialized = response.text
        assert other_email not in serialized
        assert str(other_company_id) not in serialized

        logged = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.log_sistema "
                "WHERE usuario_id=:id AND accion='DATA_EXPORT' AND modulo='ACCOUNT_EXPORT'"
            ),
            {"id": owner_id},
        )
        assert logged == 1
    finally:
        await db_session.execute(
            text("DELETE FROM public.solicitud_eliminacion_cuenta WHERE usuario_id=:id"),
            {"id": owner_id},
        )
        await db_session.commit()
        await _cleanup_registration(db_session, owner_id, company_id)
        await _cleanup_registration(db_session, other_id, other_company_id)
        for user_id in (owner_id, other_id):
            if await db_session.scalar(
                text("SELECT 1 FROM public.usuario WHERE usuario_id=:id"), {"id": user_id}
            ):
                await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_collaborator_exports_profile_services_and_specialties(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email, application_id = await _create_identity(
        db_session, role_code="COLABORADOR", profile=True
    )
    collaborator_id = await db_session.scalar(
        text("SELECT colaborador_id FROM public.colaborador WHERE usuario_id=:id"), {"id": user_id}
    )
    await db_session.execute(
        text(
            "INSERT INTO public.servicio_profesional "
            "(colaborador_id,nombre,descripcion,tarifa_referencial,modalidad) "
            "VALUES (:c,'Asesoría tributaria','Revisión mensual',50,'VIRTUAL')"
        ),
        {"c": collaborator_id},
    )
    await db_session.execute(
        text(
            "INSERT INTO public.colaborador_especialidad "
            "(colaborador_id,especialidad_id,es_principal) "
            "SELECT :c, especialidad_id, true FROM public.especialidad_profesional "
            "WHERE codigo='TRIBUTARIO'"
        ),
        {"c": collaborator_id},
    )
    await db_session.commit()
    try:
        async with api_client(_settings(migrated_database)) as client:
            await _login_collaborator(client, email)
            response = await client.get(_EXPORT)
        assert response.status_code == 200, response.text
        payload = json.loads(response.content)
        AccountExportResponse.model_validate(payload)
        assert payload["cuenta"]["rol"] == "COLABORADOR"
        assert payload["empresas"] == []
        profile = payload["colaborador"]
        assert profile["id"] == str(collaborator_id)
        assert profile["profesion"] == "Contadora"
        assert [s["nombre"] for s in profile["servicios"]] == ["Asesoría tributaria"]
        assert [e["codigo"] for e in profile["especialidades"]] == ["TRIBUTARIO"]
        assert isinstance(profile["preferencias_notificacion"], list)
        # Las rutas internas de archivos privados no se exponen.
        assert "private/cv-key" not in response.text
        assert not (_all_keys(payload) & _FORBIDDEN_KEYS)
    finally:
        await db_session.execute(
            text("DELETE FROM public.servicio_profesional WHERE colaborador_id=:c"),
            {"c": collaborator_id},
        )
        await db_session.execute(
            text("DELETE FROM public.colaborador_especialidad WHERE colaborador_id=:c"),
            {"c": collaborator_id},
        )
        await db_session.commit()
        await _cleanup_profile(
            db_session,
            user_ids=[user_id],
            application_ids=[application_id] if application_id else [],
        )


@pytest.mark.asyncio
async def test_export_requires_session_and_non_admin_role(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, admin_settings, credentials = await _admin_session(migrated_database, db_session)
    try:
        async with api_client(_settings(migrated_database)) as anonymous:
            await csrf_token(anonymous)
            assert (await anonymous.get(_EXPORT)).status_code == 401
        admin_email, secret = credentials.split("|", maxsplit=1)
        async with api_client(admin_settings) as admin:
            await _login_admin(admin, admin_email, secret)
            forbidden = await admin.get(_EXPORT)
        assert forbidden.status_code == 403
        assert forbidden.json()["error"]["code"] == "ACCOUNT_EXPORT_ROLE_FORBIDDEN"
    finally:
        await cleanup_user(db_session, UUID(str(admin_id)))
