"""Contexto activo por sesion, aislamiento de propiedad y edicion de empresas."""

import uuid
from datetime import date

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import cleanup_user
from tests.integration.api.test_company_registration import _login, _registration_payload


async def test_active_company_is_session_scoped_and_blocks_foreign_or_inactive_ids(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    first_id: str | None = None
    second_id: str | None = None
    foreign_id: str | None = None
    try:
        async with api_client(settings) as owner:
            owner_csrf = await _login(owner, owner_email)
            first_payload = await _registration_payload(db_session)
            first = await owner.post(
                "/api/v1/companies",
                json=first_payload,
                headers={"X-CSRF-Token": owner_csrf},
            )
            assert first.status_code == 201, first.text
            first_id = first.json()["id"]
            second_payload = await _registration_payload(db_session)
            second = await owner.post(
                "/api/v1/companies",
                json=second_payload,
                headers={"X-CSRF-Token": owner_csrf},
            )
            assert second.status_code == 201, second.text
            second_id = second.json()["id"]
            foreign_error = await owner.post(
                f"/api/v1/companies/{uuid.uuid4()}/activate",
                headers={"X-CSRF-Token": owner_csrf},
            )

            async with api_client(settings) as other:
                other_csrf = await _login(other, other_email)
                foreign_payload = await _registration_payload(db_session)
                foreign = await other.post(
                    "/api/v1/companies",
                    json=foreign_payload,
                    headers={"X-CSRF-Token": other_csrf},
                )
                assert foreign.status_code == 201, foreign.text
                foreign_id = foreign.json()["id"]
                foreign_error = await owner.post(
                    f"/api/v1/companies/{foreign_id}/activate",
                    headers={"X-CSRF-Token": owner_csrf},
                )

            assert foreign_error.status_code == 404
            assert foreign_error.json()["error"]["code"] == "COMPANY_NOT_FOUND"

            async with api_client(settings) as other_session:
                other_csrf = await _login(other_session, owner_email)
                owner_session_b = await owner.post(
                    f"/api/v1/companies/{second_id}/activate",
                    headers={"X-CSRF-Token": owner_csrf},
                )
                owner_me = await owner.get("/api/v1/auth/me")
                session_b_me = await other_session.get("/api/v1/auth/me")
                companies = await owner.get("/api/v1/companies")
                assert owner_session_b.status_code == 200
                assert owner_session_b.json()["active_company_id"] == second_id
                assert owner_me.json()["user"]["active_company_id"] == second_id
                assert session_b_me.json()["user"]["active_company_id"] == first_id
                active_rows = [row for row in companies.json() if row["is_active"]]
                assert [row["id"] for row in active_rows] == [second_id]
                assert other_csrf

            await db_session.execute(
                text("UPDATE public.empresa SET estado='SUSPENDIDA' WHERE empresa_id=:id"),
                {"id": first_id},
            )
            await db_session.commit()
            inactive_error = await owner.post(
                f"/api/v1/companies/{first_id}/activate",
                headers={"X-CSRF-Token": owner_csrf},
            )
            still_active = await owner.get("/api/v1/companies")
        assert inactive_error.status_code == 409
        assert inactive_error.json()["error"]["code"] == "COMPANY_NOT_ACTIVE"
        assert [row["id"] for row in still_active.json() if row["is_active"]] == [second_id]
    finally:
        await _cleanup_company_and_user(db_session, owner_id, first_id, second_id)
        await _cleanup_company_and_user(db_session, other_id, foreign_id)


async def test_company_patch_is_owner_scoped_and_requires_sensitive_confirmation(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    owner_id, owner_email = await create_company_user(db_session)
    other_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as owner:
            owner_csrf = await _login(owner, owner_email)
            payload = await _registration_payload(db_session)
            created = await owner.post(
                "/api/v1/companies", json=payload, headers={"X-CSRF-Token": owner_csrf}
            )
            assert created.status_code == 201, created.text
            company_id = created.json()["id"]
            original_person = await db_session.scalar(
                text(
                    "SELECT tipo_persona::text FROM public.estructura_societaria "
                    "WHERE estructura_societaria_id=:id"
                ),
                {"id": payload["estructura_societaria_id"]},
            )
            alternate_structure = await db_session.execute(
                text(
                    "SELECT estructura_societaria_id,tipo_persona::text AS tipo_persona "
                    "FROM public.estructura_societaria WHERE activo "
                    "AND tipo_persona<>CAST(:person AS public.tipo_persona_enum) LIMIT 1"
                ),
                {"person": original_person},
            )
            alternate = alternate_structure.mappings().one()
            structure_update = await owner.patch(
                f"/api/v1/companies/{company_id}",
                json={
                    "estructura_societaria_id": str(alternate["estructura_societaria_id"]),
                    "confirmar_datos_sensibles": True,
                },
                headers={"X-CSRF-Token": owner_csrf},
            )
            assert structure_update.status_code == 200, structure_update.text
            assert structure_update.json()["tipo_persona"] == alternate["tipo_persona"]
            if alternate["tipo_persona"] == "JURIDICA":
                invalid_regime = await owner.patch(
                    f"/api/v1/companies/{company_id}",
                    json={
                        "regimen_tributario": "RIMPE_EMPRENDEDOR",
                        "confirmar_datos_sensibles": True,
                    },
                    headers={"X-CSRF-Token": owner_csrf},
                )
                assert invalid_regime.status_code == 422
            harmless = await owner.patch(
                f"/api/v1/companies/{company_id}",
                json={"nombre_comercial": "Acme Actualizada"},
                headers={"X-CSRF-Token": owner_csrf},
            )
            sensitive = await owner.patch(
                f"/api/v1/companies/{company_id}",
                json={"agente_retencion": True},
                headers={"X-CSRF-Token": owner_csrf},
            )
            confirmed = await owner.patch(
                f"/api/v1/companies/{company_id}",
                json={"agente_retencion": True, "confirmar_datos_sensibles": True},
                headers={"X-CSRF-Token": owner_csrf},
            )
            representative_unconfirmed = await owner.patch(
                f"/api/v1/companies/{company_id}",
                json={"representante": {"nombre": "Representante Editada", "cedula": "0912345678"}},
                headers={"X-CSRF-Token": owner_csrf},
            )
            representative_confirmed = await owner.patch(
                f"/api/v1/companies/{company_id}",
                json={
                    "representante": {"nombre": "Representante Editada", "cedula": "0912345678"},
                    "confirmar_datos_sensibles": True,
                },
                headers={"X-CSRF-Token": owner_csrf},
            )
            async with api_client(settings) as other:
                other_csrf = await _login(other, other_email)
                forbidden = await other.patch(
                    f"/api/v1/companies/{company_id}",
                    json={"nombre_comercial": "Manipulada"},
                    headers={"X-CSRF-Token": other_csrf},
                )
        assert harmless.status_code == 200
        assert harmless.json()["nombre_comercial"] == "Acme Actualizada"
        assert sensitive.status_code == 409
        assert sensitive.json()["error"]["code"] == "COMPANY_SENSITIVE_CONFIRMATION_REQUIRED"
        assert confirmed.status_code == 200
        assert confirmed.json()["agente_retencion"] is True
        assert representative_unconfirmed.status_code == 409
        assert representative_confirmed.status_code == 200
        audit_values = await db_session.scalar(
            text(
                "SELECT valores_nuevos FROM public.auditoria_cambio "
                "WHERE registro_id=(SELECT representante_legal_id FROM "
                "public.empresa_representante_legal WHERE empresa_id=:id) "
                "ORDER BY created_at DESC LIMIT 1"
            ),
            {"id": company_id},
        )
        assert "cedula" not in audit_values
        assert forbidden.status_code == 404
    finally:
        await _cleanup_company_and_user(db_session, owner_id, company_id)
        await _cleanup_company_and_user(db_session, other_id)


async def _cleanup_company_and_user(
    session: AsyncSession,
    user_id: uuid.UUID,
    *company_ids: str | None,
) -> None:
    await session.execute(text("DELETE FROM public.empresa WHERE usuario_id=:id"), {"id": user_id})
    await session.execute(
        text(
            "DELETE FROM public.auditoria_cambio WHERE usuario_id=:id OR registro_id IN "
            "(SELECT empresa_id FROM public.empresa WHERE usuario_id=:id)"
        ),
        {"id": user_id},
    )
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
    await session.commit()
    await cleanup_user(session, user_id)


async def test_company_edit_uses_ecuador_date_and_accepts_contact_only_changes(
    migrated_database: str,
    db_session: AsyncSession,
    monkeypatch,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    payload = await _registration_payload(db_session)
    company_id: str | None = None
    monkeypatch.setattr(
        "app.modules.companies.registration._today_in_ecuador",
        lambda now=None: date(2026, 12, 4),
    )
    try:
        async with api_client(settings) as client:
            csrf = await _login(client, email)
            headers = {"X-CSRF-Token": csrf}
            created = await client.post("/api/v1/companies", json=payload, headers=headers)
            assert created.status_code == 201, created.text
            company_id = created.json()["id"]
            future = await client.patch(
                f"/api/v1/companies/{company_id}",
                json={"fecha_constitucion": "2026-12-05", "confirmar_datos_sensibles": True},
                headers=headers,
            )
            current_local_day = await client.patch(
                f"/api/v1/companies/{company_id}",
                json={"fecha_constitucion": "2026-12-04", "confirmar_datos_sensibles": True},
                headers=headers,
            )
            contact = await client.patch(
                f"/api/v1/companies/{company_id}",
                json={"correo_empresarial": "nuevo@acme.example"},
                headers=headers,
            )
        assert future.status_code == 422
        assert future.json()["error"]["field_errors"]["fecha_constitucion"] == [
            "La fecha de constitución no puede ser futura en Ecuador."
        ]
        assert current_local_day.status_code == 200, current_local_day.text
        assert contact.status_code == 200, contact.text
        assert contact.json()["correo_empresarial"] == "nuevo@acme.example"
    finally:
        await _cleanup_company_and_user(db_session, user_id, company_id)
