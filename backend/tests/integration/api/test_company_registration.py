"""Registro transaccional de empresa desde el onboarding autenticado."""

import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    csrf_token,
)


async def _login(client, email: str) -> str:
    token = await csrf_token(client)
    response = await client.post(
        "/api/v1/auth/login",
        json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
        headers={"X-CSRF-Token": token},
    )
    assert response.status_code == 200
    return response.cookies["safe_csrf"]


async def _registration_payload(session: AsyncSession, *, ruc: str | None = None) -> dict:
    activity_id = await session.scalar(
        text("SELECT actividad_economica_id FROM public.actividad_economica WHERE activo LIMIT 1")
    )
    structure_id = await session.scalar(
        text(
            "SELECT estructura_societaria_id FROM public.estructura_societaria "
            "WHERE activo AND tipo_persona='JURIDICA' ORDER BY codigo LIMIT 1"
        )
    )
    assert activity_id is not None and structure_id is not None
    return {
        "ruc": ruc or f"179{uuid.uuid4().int % 10**7:07d}001",
        "razon_social": "Acme Ecuador Cia. Ltda.",
        "nombre_comercial": "Acme",
        "tipo_persona": "JURIDICA",
        "estructura_societaria_id": str(structure_id),
        "regimen_tributario": "GENERAL",
        "actividad_economica_id": str(activity_id),
        "fecha_constitucion": "2020-01-15",
        "numero_empleados": 12,
        "lleva_contabilidad": True,
        "agente_retencion": False,
        "correo_empresarial": "contacto@acme.example",
        "telefono_empresarial": "+593 2 555 0101",
        "sitio_web": "https://acme.example",
        "representante": {"nombre": "Ada Lovelace", "cedula": "1710034065"},
        "provincia": "Pichincha",
        "ciudad": "Quito",
        "direccion": "Av. SAFE 123",
    }


async def _cleanup_registration(
    session: AsyncSession, user_id: uuid.UUID, company_id: str | None
) -> None:
    if company_id is not None:
        await session.execute(
            text("DELETE FROM public.empresa WHERE empresa_id=:id"), {"id": company_id}
        )
    else:
        await session.execute(
            text("DELETE FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
        )
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.execute(
        text("DELETE FROM public.suscripcion WHERE usuario_id=:id"), {"id": user_id}
    )
    await session.commit()
    await cleanup_user(session, user_id)


async def test_company_registration_is_authenticated_and_csrf_protected(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    try:
        async with api_client(settings) as client:
            unauthenticated = await client.post("/api/v1/companies", json=payload)
            csrf = await _login(client, email)
            missing_csrf = await client.post("/api/v1/companies", json=payload)
            created = await client.post(
                "/api/v1/companies",
                json=payload,
                headers={"X-CSRF-Token": csrf},
            )
        assert unauthenticated.status_code == 401
        assert missing_csrf.status_code == 403
        assert created.status_code == 201
    finally:
        await _cleanup_registration(db_session, user_id, None)


async def test_non_company_role_cannot_register_company(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    collaborator_role = await db_session.scalar(
        text("SELECT rol_id FROM public.rol WHERE codigo='COLABORADOR'")
    )
    await db_session.execute(
        text("UPDATE public.usuario SET rol_id=:role WHERE usuario_id=:id"),
        {"role": collaborator_role, "id": user_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "COMPANY_ROLE_REQUIRED"
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
            )
            == 0
        )
    finally:
        await _cleanup_registration(db_session, user_id, None)


async def test_registration_rejects_extra_sensitive_fields_and_invalid_ruc(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            headers = {"X-CSRF-Token": csrf}
            extra_field = await client.post(
                "/api/v1/companies",
                json={**payload, "owner_user_id": str(user_id)},
                headers=headers,
            )
            malformed = await client.post(
                "/api/v1/companies",
                json={**payload, "ruc": "1792146739002"},
                headers=headers,
            )
        assert extra_field.status_code == 422
        assert malformed.status_code == 422
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
            )
            == 0
        )
    finally:
        await _cleanup_registration(db_session, user_id, None)


async def test_registration_rejects_future_constitution_date_in_ecuador_timezone(
    migrated_database: str,
    db_session: AsyncSession,
    monkeypatch,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    payload["fecha_constitucion"] = "2026-12-05"
    monkeypatch.setattr(
        "app.modules.companies.registration._today_in_ecuador",
        lambda now=None: date(2026, 12, 4),
    )
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert response.status_code == 422
        error = response.json()["error"]
        assert error["code"] == "COMPANY_DATE_IN_FUTURE"
        assert error["field_errors"]["fecha_constitucion"] == [
            "La fecha de constitución no puede ser futura en Ecuador."
        ]
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
            )
            == 0
        )
    finally:
        await _cleanup_registration(db_session, user_id, None)


async def test_registration_email_error_is_specific_and_in_spanish(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    payload["correo_empresarial"] = "correo-incompleto"
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert response.status_code == 422
        error = response.json()["error"]
        assert "correo_empresarial" in error["field_errors"]
        assert (
            "Ingresa un correo electrónico válido." in error["field_errors"]["correo_empresarial"]
        )
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
            )
            == 0
        )
    finally:
        await _cleanup_registration(db_session, user_id, None)


async def test_company_registration_persists_summary_and_representative_atomically(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
            owned = await client.get("/api/v1/companies")
        assert response.status_code == 201, response.text
        body = response.json()
        company_id = body["id"]
        assert body["ruc"] == payload["ruc"]
        assert body["razon_social"] == payload["razon_social"]
        assert body["tamano_empresa"] == "PEQUENA"
        assert body["fuente_clasificacion_tamano"] == "PERSONAL_REGISTRADO"
        assert body["ventas_anuales"] is None
        assert body["periodo_ventas_anuales"] is None
        assert body["representante"]["nombre"] == "Ada Lovelace"
        assert "cedula" not in body["representante"]
        assert owned.status_code == 200
        assert len(owned.json()) == 1
        assert owned.json()[0]["representante"]["cedula"] == payload["representante"]["cedula"]
        assert (
            await db_session.scalar(
                text("SELECT usuario_id FROM public.empresa WHERE empresa_id=:id"),
                {"id": company_id},
            )
            == user_id
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT COUNT(*) FROM public.empresa_representante_legal WHERE empresa_id=:id"
                ),
                {"id": company_id},
            )
            == 1
        )
        audit = (
            await db_session.execute(
                text(
                    "SELECT valores_nuevos FROM public.auditoria_cambio "
                    "WHERE tabla_afectada='empresa' AND registro_id=:id"
                ),
                {"id": company_id},
            )
        ).scalar_one()
        assert payload["representante"]["cedula"] not in str(audit)
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


async def test_society_can_register_rimpe_emprendedor_and_size_uses_declared_sales(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    payload.update(
        {
            "regimen_tributario": "RIMPE_EMPRENDEDOR",
            "ventas_anuales": 120000,
            "periodo_ventas_anuales": 2025,
        }
    )
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert response.status_code == 201, response.text
        body = response.json()
        company_id = body["id"]
        assert body["regimen_tributario"] == "RIMPE_EMPRENDEDOR"
        assert body["tamano_empresa"] == "PEQUENA"
        assert Decimal(body["ventas_anuales"]) == Decimal("120000.00")
        assert body["periodo_ventas_anuales"] == 2025
        assert body["fuente_clasificacion_tamano"] == "VENTAS_ANUALES_DECLARADAS"
        stored = (
            (
                await db_session.execute(
                    text(
                        "SELECT ventas_anuales,periodo_ventas_anuales,"
                        "fuente_clasificacion_tamano,tamano_empresa::text AS tamano "
                        "FROM public.empresa WHERE empresa_id=:id"
                    ),
                    {"id": company_id},
                )
            )
            .mappings()
            .one()
        )
        assert str(stored["ventas_anuales"]) == "120000.00"
        assert stored["periodo_ventas_anuales"] == 2025
        assert stored["tamano"] == "PEQUENA"
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


async def test_society_cannot_register_as_rimpe_negocio_popular_or_skip_accounting(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            headers = {"X-CSRF-Token": csrf}
            popular = await client.post(
                "/api/v1/companies",
                json={**payload, "regimen_tributario": "RIMPE_NEGOCIO_POPULAR"},
                headers=headers,
            )
            no_accounting = await client.post(
                "/api/v1/companies", json={**payload, "lleva_contabilidad": False}, headers=headers
            )
        assert popular.status_code == 422
        assert popular.json()["error"]["code"] == "ONBOARDING_SELECTION_INVALID"
        assert no_accounting.status_code == 422
        assert no_accounting.json()["error"]["code"] == "COMPANY_ACCOUNTING_REQUIRED"
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
            )
            == 0
        )
    finally:
        await _cleanup_registration(db_session, user_id, None)


async def test_natural_company_with_zero_employees_uses_headcount_fallback(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    natural_structure = await db_session.scalar(
        text(
            "SELECT estructura_societaria_id FROM public.estructura_societaria "
            "WHERE activo AND tipo_persona='NATURAL' LIMIT 1"
        )
    )
    assert natural_structure is not None
    payload.update(
        {
            "tipo_persona": "NATURAL",
            "estructura_societaria_id": str(natural_structure),
            "regimen_tributario": "GENERAL",
            "numero_empleados": 0,
            "lleva_contabilidad": False,
        }
    )
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert response.status_code == 201, response.text
        body = response.json()
        company_id = body["id"]
        assert body["tamano_empresa"] == "MICRO"
        assert body["fuente_clasificacion_tamano"] == "PERSONAL_REGISTRADO"
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


async def test_duplicate_ruc_returns_conflict_without_creating_second_company(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            first = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
            assert first.status_code == 201, first.text
            company_id = first.json()["id"]
            duplicate = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["code"] == "COMPANY_RUC_ALREADY_REGISTERED"
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE ruc=:ruc"),
                {"ruc": payload["ruc"]},
            )
            == 1
        )
    finally:
        await _cleanup_registration(db_session, user_id, company_id)


async def test_company_list_does_not_expose_another_users_company(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    company_id: str | None = None
    try:
        async with api_client(settings) as owner_client:
            csrf = await _login(owner_client, owner_email)
            created = await owner_client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert created.status_code == 201, created.text
        company_id = created.json()["id"]
        async with api_client(settings) as other_client:
            await _login(other_client, other_email)
            result = await other_client.get("/api/v1/companies")
        assert result.status_code == 200
        assert result.json() == []
    finally:
        await _cleanup_registration(db_session, owner_id, company_id)
        await _cleanup_registration(db_session, other_id, None)


async def test_invalid_catalog_reference_is_rejected_without_partial_company(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    payload["actividad_economica_id"] = str(uuid.uuid4())
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert response.status_code == 422
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE usuario_id=:id"), {"id": user_id}
            )
            == 0
        )
    finally:
        await _cleanup_registration(db_session, user_id, None)


async def test_representative_insert_failure_rolls_back_company_and_audit(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    await db_session.execute(
        text(
            "CREATE FUNCTION public.test_fail_representative_insert() RETURNS trigger "
            "LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced test failure'; END $$"
        )
    )
    await db_session.execute(
        text(
            "CREATE TRIGGER test_fail_representative_insert BEFORE INSERT "
            "ON public.empresa_representante_legal FOR EACH ROW "
            "EXECUTE FUNCTION public.test_fail_representative_insert()"
        )
    )
    await db_session.commit()
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            response = await client.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": csrf}
            )
        assert response.status_code == 500
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.empresa WHERE ruc=:ruc"),
                {"ruc": payload["ruc"]},
            )
            == 0
        )
        assert (
            await db_session.scalar(
                text("SELECT COUNT(*) FROM public.auditoria_cambio WHERE usuario_id=:id"),
                {"id": user_id},
            )
            == 0
        )
    finally:
        await db_session.execute(
            text(
                "DROP TRIGGER test_fail_representative_insert ON public.empresa_representante_legal"
            )
        )
        await db_session.execute(text("DROP FUNCTION public.test_fail_representative_insert()"))
        await db_session.commit()
        await _cleanup_registration(db_session, user_id, None)


async def test_tab_company_header_must_match_the_session_active_company(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    """EMP-01: una pestaña que muestra otra empresa no lee ni escribe en la activa."""
    from uuid import uuid4

    from tests.integration.api.test_financial_drafts import _register_company

    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            company_id, _ = await _register_company(db_session, client, email)
            same = await client.get("/api/v1/companies", headers={"X-Empresa-Id": company_id})
            other = await client.get("/api/v1/companies", headers={"X-Empresa-Id": str(uuid4())})
            without = await client.get("/api/v1/companies")
        assert same.status_code == 200
        assert other.status_code == 409
        assert other.json()["error"]["code"] == "ACTIVE_COMPANY_CHANGED"
        assert without.status_code == 200
    finally:
        await _cleanup_registration(db_session, user_id, None)
