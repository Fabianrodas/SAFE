"""Admin normative catalog authorization, versioning, and audit contracts."""

import asyncio
from datetime import date, timedelta
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Settings
from app.modules.admin.normative import (
    create_admin_normative_parameter,
    update_admin_normative_parameter,
)
from app.modules.admin.normative_schemas import AdminNormativeParameterWrite
from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_CATALOG = "/api/v1/admin/normative-catalog"


@pytest.mark.asyncio
async def test_normative_catalog_requires_admin_access(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_user(db_session, role_code="EMPRESA")
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get(_CATALOG)
            csrf = await csrf_token(client)
            login = await client.post(
                "/api/v1/auth/login",
                json={"correo": email, "password": VALID_CREDENTIAL, "recordarme": False},
                headers={"X-CSRF-Token": csrf},
            )
            assert login.status_code == 200
            denied = await client.get(_CATALOG)
        assert anonymous.status_code == 401
        assert anonymous.json()["error"]["code"] == "UNAUTHENTICATED"
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_REQUIRED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_admin_normative_parameter_versions_are_forward_only_and_audited(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    first_id: UUID | None = None
    second_id: UUID | None = None
    try:
        today = await db_session.scalar(text("SELECT CURRENT_DATE"))
        assert isinstance(today, date)
        first_start = await db_session.scalar(text("SELECT CURRENT_DATE + 2"))
        second_start = await db_session.scalar(text("SELECT CURRENT_DATE + 12"))
        assert isinstance(first_start, date) and isinstance(second_start, date)

        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            invalid_formula = await admin.post(
                f"{_CATALOG}/rules",
                json={
                    "obligacion_id": "00000000-0000-0000-0000-000000000000",
                    "nombre": "Regla no valida",
                    "formula_monto": "__import__('os').system('whoami')",
                    "vigente_desde": first_start.isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            unsupported_date_formula = await admin.post(
                f"{_CATALOG}/rules",
                json={
                    "obligacion_id": "00000000-0000-0000-0000-000000000000",
                    "nombre": "Fórmula de fecha no implementada",
                    "formula_fecha": "periodo + 1",
                    "vigente_desde": first_start.isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            parameter_payload = {
                "codigo": "ROADMAP_PARAM_TEST",
                "nombre": "Parametro de prueba",
                "categoria": "TRIBUTARIO",
                "tipo_valor": "NUMERO",
                "valor": 12.5,
                "unidad": "USD",
                "fuente": "https://example.com/normativa",
                "vigente_desde": first_start.isoformat(),
                "activo": True,
            }
            csrf_denied = await admin.post(f"{_CATALOG}/parameters", json=parameter_payload)
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            step_up_denied = await admin.post(
                f"{_CATALOG}/parameters",
                json=parameter_payload,
                headers={"X-CSRF-Token": csrf},
            )
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            created = await admin.post(
                f"{_CATALOG}/parameters",
                json=parameter_payload,
                headers={"X-CSRF-Token": csrf},
            )
            assert created.status_code == 201, created.text
            first_id = UUID(created.json()["id"])
            second = await admin.post(
                f"{_CATALOG}/parameters",
                json={
                    **parameter_payload,
                    "valor": 15.25,
                    "vigente_desde": second_start.isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert second.status_code == 201, second.text
            second_id = UUID(second.json()["id"])
            backdated = await admin.post(
                f"{_CATALOG}/parameters",
                json={
                    **parameter_payload,
                    "codigo": "ROADMAP_BACKDATED",
                    "vigente_desde": today.isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            overlap = await admin.post(
                f"{_CATALOG}/parameters",
                json={
                    **parameter_payload,
                    "codigo": "ROADMAP_PARAM_TEST",
                    "vigente_desde": first_start.isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            catalog = await admin.get(_CATALOG)

        assert invalid_formula.status_code == 422
        assert invalid_formula.json()["error"]["code"] == "ADMIN_NORMATIVE_FORMULA_INVALID"
        assert unsupported_date_formula.status_code == 422
        assert unsupported_date_formula.json()["error"]["code"] == "ADMIN_NORMATIVE_FORMULA_INVALID"
        assert csrf_denied.status_code == 403
        assert csrf_denied.json()["error"]["code"] == "CSRF_TOKEN_MISSING"
        assert step_up_denied.status_code == 403
        assert step_up_denied.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"
        assert backdated.status_code == 422
        assert backdated.json()["error"]["code"] == "ADMIN_NORMATIVE_VERSION_NOT_FUTURE"
        assert overlap.status_code == 409
        assert overlap.json()["error"]["code"] == "ADMIN_NORMATIVE_VERSION_ORDER_INVALID"
        assert catalog.status_code == 200, catalog.text
        assert any(
            audit["registro_id"] == str(first_id) and audit["usuario_correo"] == email
            for audit in catalog.json()["audits"]
        )
        versions = [
            item for item in catalog.json()["parameters"] if item["codigo"] == "ROADMAP_PARAM_TEST"
        ]
        assert len(versions) == 2
        closed = next(item for item in versions if item["id"] == str(first_id))
        current = next(item for item in versions if item["id"] == str(second_id))
        assert closed["vigente_hasta"] == (second_start - timedelta(days=1)).isoformat()
        assert current["vigente_desde"] == second_start.isoformat()
        audits = (
            (
                await db_session.execute(
                    text(
                        "SELECT accion,valores_anteriores,valores_nuevos "
                        "FROM public.auditoria_cambio "
                        "WHERE tabla_afectada='parametro_normativo' "
                        "AND registro_id IN (:first,:second) "
                        "ORDER BY created_at,accion"
                    ),
                    {"first": first_id, "second": second_id},
                )
            )
            .mappings()
            .all()
        )
        assert len(audits) == 3
        assert [row["accion"] for row in audits].count("INSERT") == 2
        assert [row["accion"] for row in audits].count("UPDATE") == 1
    finally:
        await db_session.execute(
            text("DELETE FROM public.auditoria_cambio WHERE registro_id IN (:first,:second)"),
            {"first": first_id, "second": second_id},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE codigo LIKE 'ROADMAP_%'")
        )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_normative_rules_create_future_versions_and_reject_overlaps(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    today = await db_session.scalar(text("SELECT CURRENT_DATE"))
    obligation_id = await db_session.scalar(
        text("SELECT obligacion_id FROM public.obligacion ORDER BY codigo LIMIT 1")
    )
    assert isinstance(today, date) and obligation_id is not None
    first_start = today + timedelta(days=3)
    next_start = today + timedelta(days=18)
    third_start = today + timedelta(days=33)
    norm_id: UUID | None = None
    rule_ids: list[UUID] = []
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            norm = await admin.post(
                f"{_CATALOG}/norms",
                json={
                    "nombre": "Norma de prueba para versiones",
                    "tipo": "RESOLUCION",
                    "institucion": "SRI",
                    "url_fuente": "https://www.sri.gob.ec/normativa",
                    "fecha_publicacion": today.isoformat(),
                    "fecha_vigencia": today.isoformat(),
                    "estado": "VIGENTE",
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert norm.status_code == 201, norm.text
            norm_id = UUID(norm.json()["id"])
            payload = {
                "obligacion_id": str(obligation_id),
                "norma_legal_id": str(norm_id),
                "nombre": "Regla de noveno dígito",
                "descripcion": "Calendario de vencimientos de prueba.",
                "noveno_digito_desde": 0,
                "noveno_digito_hasta": 9,
                "formula_fecha": "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
                "formula_monto": "${SALARIO_BASICO} * 0.1",
                "prioridad": 10,
                "vigente_desde": first_start.isoformat(),
                "activo": True,
            }
            first = await admin.post(
                f"{_CATALOG}/rules", json=payload, headers={"X-CSRF-Token": csrf}
            )
            assert first.status_code == 201, first.text
            first_id = UUID(first.json()["id"])
            rule_ids.append(first_id)
            assert first.json()["estado_publicacion"] == "BORRADOR"

            review_request = await admin.post(
                f"{_CATALOG}/rules/{first_id}/submit-review",
                json={"motivo": "Confirmar la fuente y el criterio tributario"},
                headers={"X-CSRF-Token": csrf},
            )
            assert review_request.status_code == 200, review_request.text
            assert review_request.json()["estado_publicacion"] == "EN_REVISION"
            missing_amount_review = await admin.post(
                f"{_CATALOG}/rules/{first_id}/review",
                json={
                    "decision": "APROBAR",
                    "formula_fecha_validada": True,
                    "formula_monto_validada": False,
                    "motivo": "La fórmula de monto aún debe comprobarse",
                },
                headers={"X-CSRF-Token": csrf},
            )
            reviewed = await admin.post(
                f"{_CATALOG}/rules/{first_id}/review",
                json={
                    "decision": "APROBAR",
                    "formula_fecha_validada": True,
                    "formula_monto_validada": True,
                    "motivo": "Se validaron por separado fecha y monto",
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert reviewed.status_code == 200, reviewed.text
            assert reviewed.json()["estado_publicacion"] == "EN_REVISION"
            assert reviewed.json()["revision_aprobada"] is True
            published = await admin.post(
                f"{_CATALOG}/rules/{first_id}/publish",
                json={"motivo": "Publicación aprobada para el siguiente periodo"},
                headers={"X-CSRF-Token": csrf},
            )
            assert published.status_code == 200, published.text
            assert published.json()["estado_publicacion"] == "PUBLICADA"

            second = await admin.put(
                f"{_CATALOG}/rules/{first_id}",
                json={**payload, "vigente_desde": next_start.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            assert second.status_code == 200, second.text
            second_id = UUID(second.json()["id"])
            rule_ids.append(second_id)
            assert second_id != first_id
            assert second.json()["estado_publicacion"] == "BORRADOR"
            previous_before_publish = await db_session.scalar(
                text(
                    "SELECT vigente_hasta FROM public.regla_obligacion "
                    "WHERE regla_obligacion_id=:id"
                ),
                {"id": first_id},
            )
            assert previous_before_publish is None

            await admin.post(
                f"{_CATALOG}/rules/{second_id}/submit-review",
                json={"motivo": "Revisar la continuidad de la vigencia"},
                headers={"X-CSRF-Token": csrf},
            )
            await admin.post(
                f"{_CATALOG}/rules/{second_id}/review",
                json={
                    "decision": "APROBAR",
                    "formula_fecha_validada": True,
                    "formula_monto_validada": True,
                    "motivo": "Vigencia y fórmulas revisadas",
                },
                headers={"X-CSRF-Token": csrf},
            )
            second_published = await admin.post(
                f"{_CATALOG}/rules/{second_id}/publish",
                json={"motivo": "Publicación de la siguiente versión"},
                headers={"X-CSRF-Token": csrf},
            )
            assert second_published.status_code == 200, second_published.text

            third = await admin.put(
                f"{_CATALOG}/rules/{second_id}",
                json={**payload, "vigente_desde": third_start.isoformat()},
                headers={"X-CSRF-Token": csrf},
            )
            assert third.status_code == 200, third.text
            third_id = UUID(third.json()["id"])
            rule_ids.append(third_id)
            await admin.post(
                f"{_CATALOG}/rules/{third_id}/submit-review",
                json={"motivo": "Revisar la vigencia posterior"},
                headers={"X-CSRF-Token": csrf},
            )
            await admin.post(
                f"{_CATALOG}/rules/{third_id}/review",
                json={
                    "decision": "APROBAR",
                    "formula_fecha_validada": True,
                    "formula_monto_validada": True,
                    "motivo": "La versión posterior está revisada",
                },
                headers={"X-CSRF-Token": csrf},
            )

            await db_session.execute(
                text(
                    "UPDATE public.regla_obligacion SET vigente_hasta=:end "
                    "WHERE regla_obligacion_id=:id"
                ),
                {"id": second_id, "end": third_start - timedelta(days=3)},
            )
            await db_session.commit()
            gap = await admin.post(
                f"{_CATALOG}/rules/{third_id}/publish",
                json={"motivo": "Intento con un hueco intencional"},
                headers={"X-CSRF-Token": csrf},
            )
            assert gap.status_code == 409
            assert gap.json()["error"]["code"] == "ADMIN_NORMATIVE_RULE_GAP"
            previous_after_gap = await db_session.scalar(
                text(
                    "SELECT vigente_hasta FROM public.regla_obligacion "
                    "WHERE regla_obligacion_id=:id"
                ),
                {"id": second_id},
            )
            assert previous_after_gap == third_start - timedelta(days=3)
            await db_session.execute(
                text(
                    "UPDATE public.regla_obligacion SET vigente_hasta=NULL "
                    "WHERE regla_obligacion_id=:id"
                ),
                {"id": second_id},
            )
            await db_session.commit()
            third_published = await admin.post(
                f"{_CATALOG}/rules/{third_id}/publish",
                json={"motivo": "Publicación contigua después de corregir vigencia"},
                headers={"X-CSRF-Token": csrf},
            )
            assert third_published.status_code == 200, third_published.text

            conflicting = await admin.post(
                f"{_CATALOG}/rules",
                json={
                    **payload,
                    "nombre": "Regla solapada",
                    "requiere_contabilidad": True,
                    "vigente_desde": (third_start + timedelta(days=8)).isoformat(),
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert conflicting.status_code == 201, conflicting.text
            conflict_id = UUID(conflicting.json()["id"])
            rule_ids.append(conflict_id)
            await admin.post(
                f"{_CATALOG}/rules/{conflict_id}/submit-review",
                json={"motivo": "Revisar posible solapamiento"},
                headers={"X-CSRF-Token": csrf},
            )
            await admin.post(
                f"{_CATALOG}/rules/{conflict_id}/review",
                json={
                    "decision": "APROBAR",
                    "formula_fecha_validada": True,
                    "formula_monto_validada": True,
                    "motivo": "Criterio revisado para detectar solapamientos",
                },
                headers={"X-CSRF-Token": csrf},
            )
            overlap = await admin.post(
                f"{_CATALOG}/rules/{conflict_id}/publish",
                json={"motivo": "Intento de publicar una regla solapada"},
                headers={"X-CSRF-Token": csrf},
            )

        assert missing_amount_review.status_code == 422
        assert (
            missing_amount_review.json()["error"]["code"]
            == "ADMIN_NORMATIVE_FORMULA_REVIEW_REQUIRED"
        )
        assert missing_amount_review.json()["error"]["field_errors"] == {
            "formula_monto_validada": ["Debes confirmar la revisión de la fórmula de monto."]
        }
        assert overlap.status_code == 409
        assert overlap.json()["error"]["code"] == "ADMIN_NORMATIVE_RULE_OVERLAP"
        rows = (
            (
                await db_session.execute(
                    text(
                        "SELECT regla_obligacion_id,vigente_desde,vigente_hasta,estado_publicacion,"
                        "formula_fecha_validada,formula_monto_validada,revision_solicitada_por,"
                        "revisada_por,revision_aprobada,publicada_por,publicada_en,motivo_publicacion,"
                        "norma_legal_id,created_by FROM public.regla_obligacion "
                        "WHERE regla_obligacion_id IN (:first,:second,:third) "
                        "ORDER BY vigente_desde"
                    ),
                    {"first": first_id, "second": second_id, "third": third_id},
                )
            )
            .mappings()
            .all()
        )
        assert len(rows) == 3
        assert rows[0]["vigente_desde"] == first_start
        assert rows[0]["vigente_hasta"] == next_start - timedelta(days=1)
        assert rows[1]["vigente_hasta"] == third_start - timedelta(days=1)
        assert rows[2]["vigente_desde"] == third_start
        assert rows[2]["vigente_hasta"] is None
        assert all(row["estado_publicacion"] == "PUBLICADA" for row in rows)
        assert all(row["formula_fecha_validada"] is True for row in rows)
        assert all(row["formula_monto_validada"] is True for row in rows)
        assert all(row["revision_solicitada_por"] == admin_id for row in rows)
        assert all(row["revisada_por"] == admin_id and row["revision_aprobada"] for row in rows)
        assert all(row["publicada_por"] == admin_id and row["publicada_en"] for row in rows)
        assert all(
            row["norma_legal_id"] == norm_id and row["created_by"] == admin_id for row in rows
        )
        assert rows[0]["motivo_publicacion"] == "Publicación aprobada para el siguiente periodo"
    finally:
        for rule_id in rule_ids:
            await db_session.execute(
                text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
                {"id": str(rule_id)},
            )
            await db_session.execute(
                text("DELETE FROM public.regla_obligacion WHERE regla_obligacion_id=:id"),
                {"id": rule_id},
            )
        if norm_id:
            await db_session.execute(
                text("DELETE FROM public.auditoria_cambio WHERE registro_id=:id"),
                {"id": str(norm_id)},
            )
            await db_session.execute(
                text("DELETE FROM public.norma_legal WHERE norma_legal_id=:id"),
                {"id": norm_id},
            )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_admin_normative_norms_obligations_and_special_parameter_values_are_validated(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    norm_id: UUID | None = None
    obligation_id: UUID | None = None
    param_id: UUID | None = None
    today = await db_session.scalar(text("SELECT CURRENT_DATE"))
    assert isinstance(today, date)
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            invalid_norm = await admin.post(
                f"{_CATALOG}/norms",
                json={
                    "nombre": "Norma sin fuente segura",
                    "tipo": "RESOLUCION",
                    "institucion": "SRI",
                    "url_fuente": "http://example.com/normativa",
                    "fecha_vigencia": today.isoformat(),
                    "estado": "VIGENTE",
                },
                headers={"X-CSRF-Token": csrf},
            )
            norm = await admin.post(
                f"{_CATALOG}/norms",
                json={
                    "nombre": "Norma de prueba roadmap",
                    "tipo": "RESOLUCION",
                    "institucion": "SRI",
                    "numero": "TEST-2026",
                    "url_fuente": "https://www.sri.gob.ec/normativa",
                    "fecha_publicacion": (today - timedelta(days=60)).isoformat(),
                    "fecha_vigencia": (today - timedelta(days=30)).isoformat(),
                    "estado": "VIGENTE",
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert norm.status_code == 201, norm.text
            norm_id = UUID(norm.json()["id"])
            edited_norm = await admin.put(
                f"{_CATALOG}/norms/{norm_id}",
                json={**norm.json(), "nombre": "Norma de prueba actualizada"},
                headers={"X-CSRF-Token": csrf},
            )
            created_obligation = await admin.post(
                f"{_CATALOG}/obligations",
                json={
                    "codigo": "ROADMAP_OBLIGATION_TEST",
                    "nombre": "Obligación de prueba",
                    "categoria": "TRIBUTARIA",
                    "periodicidad": "MENSUAL",
                    "usa_noveno_digito": True,
                    "permite_monto_estimado": False,
                    "activo": True,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert created_obligation.status_code == 201, created_obligation.text
            obligation_id = UUID(created_obligation.json()["id"])
            existing_code = await db_session.scalar(
                text("SELECT codigo FROM public.obligacion WHERE obligacion_id<>:id LIMIT 1"),
                {"id": obligation_id},
            )
            duplicate_code = await admin.put(
                f"{_CATALOG}/obligations/{obligation_id}",
                json={**created_obligation.json(), "codigo": existing_code},
                headers={"X-CSRF-Token": csrf},
            )
            edited_obligation = await admin.put(
                f"{_CATALOG}/obligations/{obligation_id}",
                json={**created_obligation.json(), "nombre": "Obligación actualizada"},
                headers={"X-CSRF-Token": csrf},
            )
            bad_table = await admin.post(
                f"{_CATALOG}/parameters",
                json={
                    "norma_legal_id": str(norm_id),
                    "codigo": "DIA_VENCIMIENTO_RUC",
                    "nombre": "Vencimientos RUC inválidos",
                    "categoria": "TRIBUTARIO",
                    "tipo_valor": "TABLA",
                    "valor": {"0": 15, "1": 40},
                    "fuente": "https://www.sri.gob.ec/normativa",
                    "vigente_desde": (today + timedelta(days=8)).isoformat(),
                    "activo": True,
                },
                headers={"X-CSRF-Token": csrf},
            )
            bad_number = await admin.post(
                f"{_CATALOG}/parameters",
                json={
                    "codigo": "ROADMAP_BAD_NUMBER",
                    "nombre": "Número inválido",
                    "categoria": "TRIBUTARIO",
                    "tipo_valor": "NUMERO",
                    "valor": "12.5",
                    "fuente": "https://www.sri.gob.ec/normativa",
                    "vigente_desde": (today + timedelta(days=8)).isoformat(),
                    "activo": True,
                },
                headers={"X-CSRF-Token": csrf},
            )
            valid_table = await admin.post(
                f"{_CATALOG}/parameters",
                json={
                    "norma_legal_id": str(norm_id),
                    "codigo": "DIA_VENCIMIENTO_RUC",
                    "nombre": "Vencimientos RUC prueba",
                    "categoria": "TRIBUTARIO",
                    "tipo_valor": "TABLA",
                    "valor": {str(digit): digit + 1 for digit in range(10)},
                    "fuente": "https://www.sri.gob.ec/normativa",
                    "vigente_desde": (today + timedelta(days=9)).isoformat(),
                    "activo": True,
                },
                headers={"X-CSRF-Token": csrf},
            )
            assert valid_table.status_code == 201, valid_table.text
            param_id = UUID(valid_table.json()["id"])
            catalog = await admin.get(_CATALOG)

        assert invalid_norm.status_code == 422
        assert invalid_norm.json()["error"]["code"] == "ADMIN_NORMATIVE_SOURCE_REQUIRED"
        assert edited_norm.status_code == 200, edited_norm.text
        assert edited_norm.json()["nombre"] == "Norma de prueba actualizada"
        assert edited_obligation.status_code == 200, edited_obligation.text
        assert edited_obligation.json()["nombre"] == "Obligación actualizada"
        assert duplicate_code.status_code == 409
        assert duplicate_code.json()["error"]["code"] == "ADMIN_NORMATIVE_CODE_EXISTS"
        assert bad_table.status_code == 422
        assert bad_table.json()["error"]["code"] == "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID"
        assert bad_number.status_code == 422
        assert bad_number.json()["error"]["code"] == "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID"
        assert catalog.status_code == 200
        body = catalog.json()
        assert any(row["id"] == str(norm_id) for row in body["norms"])
        assert any(row["id"] == str(obligation_id) for row in body["obligations"])
        assert any(row["id"] == str(param_id) for row in body["parameters"])
        assert body["formulas_require_expert_review"] is True
        audit_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.auditoria_cambio WHERE registro_id IN "
                "(:norm,:obligation,:parameter)"
            ),
            {"norm": norm_id, "obligation": obligation_id, "parameter": param_id},
        )
        assert audit_count == 5
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.auditoria_cambio WHERE registro_id IN "
                "(:norm,:obligation,:parameter)"
            ),
            {"norm": norm_id, "obligation": obligation_id, "parameter": param_id},
        )
        if param_id is not None:
            await db_session.execute(
                text("DELETE FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
                {"id": param_id},
            )
        if obligation_id is not None:
            await db_session.execute(
                text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
                {"id": obligation_id},
            )
        if norm_id is not None:
            await db_session.execute(
                text("DELETE FROM public.norma_legal WHERE norma_legal_id=:id"),
                {"id": norm_id},
            )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_concurrent_parameter_versions_use_a_consistent_lock_order(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, *_ = await _admin_context(migrated_database, db_session)
    engine = create_async_engine(
        Settings(_env_file=None, database_url=migrated_database).async_database_url()
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)
    update_session = factory()
    create_session = factory()
    observer = factory()
    update_task: asyncio.Task[dict[str, object]] | None = None
    create_task: asyncio.Task[dict[str, object]] | None = None
    code = "ROADMAP_LOCK_ORDER"
    try:
        today = await db_session.scalar(text("SELECT CURRENT_DATE"))
        assert isinstance(today, date)
        seed_start = today + timedelta(days=2)
        middle_start = today + timedelta(days=10)
        latest_start = today + timedelta(days=20)

        seed = AdminNormativeParameterWrite(
            codigo=code,
            nombre="Parámetro de bloqueo",
            categoria="TRIBUTARIO",
            tipo_valor="NUMERO",
            valor=1,
            fuente="https://example.com/normativa",
            vigente_desde=seed_start,
        )
        seed_record = await create_admin_normative_parameter(
            update_session, seed, actor_id=admin_id
        )
        await update_session.commit()
        seed_id = UUID(str(seed_record["id"]))

        await create_session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:bucket,0))"),
            {"bucket": code},
        )
        process_id = await update_session.scalar(text("SELECT pg_backend_pid()"))
        update_task = asyncio.create_task(
            update_admin_normative_parameter(
                update_session,
                seed_id,
                seed.model_copy(update={"valor": 3, "vigente_desde": latest_start}),
                actor_id=admin_id,
            )
        )
        for _ in range(200):
            wait_event = await observer.scalar(
                text("SELECT wait_event_type FROM pg_stat_activity WHERE pid=:pid"),
                {"pid": process_id},
            )
            if wait_event == "Lock":
                break
            await asyncio.sleep(0.01)
        else:
            raise AssertionError("la actualización no esperó por el lock de versión")

        create_task = asyncio.create_task(
            create_admin_normative_parameter(
                create_session,
                seed.model_copy(update={"valor": 2, "vigente_desde": middle_start}),
                actor_id=admin_id,
            )
        )
        created: dict[str, object] | Exception
        try:
            created = await asyncio.wait_for(create_task, timeout=8)
        except Exception as exc:
            created = exc
        if isinstance(created, Exception):
            await create_session.rollback()
        else:
            await create_session.commit()
        updated: dict[str, object] | Exception
        try:
            updated = await asyncio.wait_for(update_task, timeout=8)
        except Exception as exc:
            updated = exc
        if isinstance(updated, Exception):
            await update_session.rollback()
        else:
            await update_session.commit()

        assert not isinstance(created, Exception), f"creación concurrente falló: {created}"
        assert not isinstance(updated, Exception), f"actualización concurrente falló: {updated}"
        rows = (
            (
                await observer.execute(
                    text(
                        "SELECT vigente_desde,vigente_hasta FROM public.parametro_normativo "
                        "WHERE codigo=:code ORDER BY vigente_desde"
                    ),
                    {"code": code},
                )
            )
            .mappings()
            .all()
        )
        assert [row["vigente_desde"] for row in rows] == [
            seed_start,
            middle_start,
            latest_start,
        ]
        assert [row["vigente_hasta"] for row in rows] == [
            middle_start - timedelta(days=1),
            latest_start - timedelta(days=1),
            None,
        ]
    finally:
        for task in (create_task, update_task):
            if task is not None and not task.done():
                task.cancel()
        await asyncio.gather(
            *(task for task in (create_task, update_task) if task is not None),
            return_exceptions=True,
        )
        for session in (create_session, update_session, observer):
            await session.rollback()
            await session.close()
        await engine.dispose()
        await db_session.execute(
            text(
                "DELETE FROM public.auditoria_cambio WHERE registro_id IN "
                "(SELECT parametro_normativo_id FROM public.parametro_normativo WHERE codigo=:code)"
            ),
            {"code": code},
        )
        await db_session.execute(
            text("DELETE FROM public.parametro_normativo WHERE codigo=:code"), {"code": code}
        )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)
