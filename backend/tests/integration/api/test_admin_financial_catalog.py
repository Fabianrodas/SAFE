"""Admin financial catalog API security, validation, persistence and audit."""

from datetime import date
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.test_admin_normative import _admin_context
from tests.integration.api.test_admin_plans import _login_admin
from tests.integration.api.test_auth_sessions import (
    VALID_CREDENTIAL,
    cleanup_user,
    create_user,
    csrf_token,
)

_CATALOG = "/api/v1/admin/financial-catalog"


async def _cleanup_financial_records(session: AsyncSession, ids: dict[str, UUID]) -> None:
    if not ids:
        return
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE registro_id=ANY(CAST(:ids AS uuid[]))"),
        {"ids": list(ids.values())},
    )
    cleanup_order = (
        ("benchmark", "DELETE FROM public.benchmark_indicador WHERE benchmark_id=:id"),
        (
            "cluster_indicator",
            "DELETE FROM public.cluster_indicador WHERE cluster_indicador_id=:id",
        ),
        (
            "cluster_concept",
            "DELETE FROM public.cluster_concepto_financiero WHERE cluster_concepto_id=:id",
        ),
        ("indicator", "DELETE FROM public.indicador WHERE indicador_id=:id"),
        ("concept", "DELETE FROM public.concepto_financiero WHERE concepto_financiero_id=:id"),
    )
    for key, query in cleanup_order:
        record_id = ids.get(key)
        if record_id is not None:
            await session.execute(text(query), {"id": record_id})
    for key in (
        "dependent_magnitude",
        "scoped_magnitude",
        "unavailable_global_magnitude",
        "magnitude",
    ):
        record_id = ids.get(key)
        if record_id is not None:
            await session.execute(
                text("DELETE FROM public.magnitud_derivada WHERE magnitud_derivada_id=:id"),
                {"id": record_id},
            )
    await session.commit()


@pytest.mark.asyncio
async def test_financial_catalog_requires_admin_access(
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
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ADMIN_REQUIRED"
    finally:
        await cleanup_user(db_session, user_id)


@pytest.mark.asyncio
async def test_financial_catalog_reads_database_configuration(
    migrated_database: str, db_session: AsyncSession
) -> None:
    _admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    try:
        async with api_client(settings) as admin:
            await _login_admin(admin, email, secret)
            response = await admin.get(_CATALOG)

        assert response.status_code == 200, response.text
        payload = response.json()
        assert isinstance(payload["concepts"], list)
        assert isinstance(payload["cluster_concepts"], list)
        assert isinstance(payload["magnitudes"], list)
        assert isinstance(payload["indicators"], list)
        assert isinstance(payload["cluster_indicators"], list)
        assert isinstance(payload["benchmarks"], list)
        assert isinstance(payload["clusters"], list)
        assert isinstance(payload["audits"], list)
        assert date.fromisoformat(payload["current_date"])
        assert all(
            "id" in item
            for key in ("concepts", "magnitudes", "indicators", "benchmarks")
            for item in payload[key]
        )
    finally:
        await cleanup_user(db_session, _admin_id)


@pytest.mark.asyncio
async def test_admin_financial_writes_compile_formulas_and_audit_atomically(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    suffix = uuid4().hex[:10].upper()
    ids: dict[str, UUID] = {}
    try:
        cluster_id = await db_session.scalar(
            text(
                "SELECT cluster_id FROM public.cluster_industria WHERE activo "
                "ORDER BY codigo LIMIT 1"
            )
        )
        assert isinstance(cluster_id, UUID)

        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            concept_payload = {
                "codigo": f"ROADMAP_ADMIN_{suffix}",
                "nombre": "Concepto de validación administrativa",
                "bloque": "COMPLEMENTARIO",
                "descripcion": "Concepto temporal de integración.",
                "tipo_dato": "NUMERICO",
                "unidad": "USD",
                "es_universal": False,
                "obligatorio": False,
                "regla_validacion": {"min": 0},
                "orden_visualizacion": 9000,
                "activo": True,
            }
            missing_csrf = await admin.post(f"{_CATALOG}/concepts", json=concept_payload)
            await db_session.execute(
                text("UPDATE public.sesion_usuario SET admin_step_up_at=NULL WHERE usuario_id=:id"),
                {"id": admin_id},
            )
            await db_session.commit()
            missing_step_up = await admin.post(
                f"{_CATALOG}/concepts",
                json=concept_payload,
                headers={"X-CSRF-Token": csrf},
            )
            assert missing_csrf.status_code == 403
            assert missing_csrf.json()["error"]["code"] == "CSRF_TOKEN_MISSING"
            assert missing_step_up.status_code == 403
            assert missing_step_up.json()["error"]["code"] == "ADMIN_STEP_UP_REQUIRED"

            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": admin_id},
            )
            await db_session.commit()
            headers = {"X-CSRF-Token": csrf}

            invalid_formula = await admin.post(
                f"{_CATALOG}/indicators",
                json={
                    "codigo": f"BAD_{suffix}",
                    "factor": "LIQUIDEZ",
                    "nombre": "Fórmula fuera de gramática",
                    "formula": "ACTIVO_CORRIENTE.__class__",
                    "activo": True,
                },
                headers=headers,
            )
            assert invalid_formula.status_code == 422
            assert invalid_formula.json()["error"]["code"] == "ADMIN_FINANCIAL_FORMULA_INVALID"

            untrusted_validation = await admin.post(
                f"{_CATALOG}/indicators",
                json={
                    "codigo": f"BAD_FLAG_{suffix}",
                    "factor": "LIQUIDEZ",
                    "nombre": "No aceptar bandera de validación del cliente",
                    "formula": "1 + 1",
                    "formula_validada": True,
                    "activo": True,
                },
                headers=headers,
            )
            assert untrusted_validation.status_code == 422

            created_concept = await admin.post(
                f"{_CATALOG}/concepts", json=concept_payload, headers=headers
            )
            assert created_concept.status_code == 201, created_concept.text
            ids["concept"] = UUID(created_concept.json()["id"])

            created_magnitude = await admin.post(
                f"{_CATALOG}/magnitudes",
                json={
                    "codigo": f"ROADMAP_MAG_{suffix}",
                    "nombre": "Magnitud compilada",
                    "descripcion": "Magnitud de integración.",
                    "expresion": "EFECTIVO + 1",
                    "version": "1.0",
                    "activo": True,
                },
                headers=headers,
            )
            assert created_magnitude.status_code == 201, created_magnitude.text
            ids["magnitude"] = UUID(created_magnitude.json()["id"])
            assert created_magnitude.json()["formula_validada"] is True

            dependent_code = f"ROADMAP_DEP_{suffix}"
            created_dependent = await admin.post(
                f"{_CATALOG}/magnitudes",
                json={
                    "codigo": dependent_code,
                    "nombre": "Magnitud dependiente",
                    "expresion": f"ROADMAP_MAG_{suffix} + 1",
                    "version": "1.0",
                    "activo": True,
                },
                headers=headers,
            )
            assert created_dependent.status_code == 201, created_dependent.text
            ids["dependent_magnitude"] = UUID(created_dependent.json()["id"])
            cyclic_update = await admin.put(
                f"{_CATALOG}/magnitudes/{ids['magnitude']}",
                json={
                    "codigo": f"ROADMAP_MAG_{suffix}",
                    "nombre": "Magnitud compilada",
                    "expresion": f"{dependent_code} + 1",
                    "version": "1.1",
                    "descripcion": "Magnitud temporal de integración.",
                    "activo": True,
                },
                headers=headers,
            )
            assert cyclic_update.status_code == 422
            assert cyclic_update.json()["error"]["code"] == "ADMIN_FINANCIAL_FORMULA_INVALID"

            indicator_payload = {
                "codigo": f"ROADMAP_IND_{suffix}",
                "factor": "LIQUIDEZ",
                "nombre": "Indicador compilado",
                "formula": "ACTIVO_CORRIENTE / PASIVO_CORRIENTE",
                "version_formula": "1.0",
                "umbral_bueno": 2,
                "umbral_regular": 1,
                "mejor_si_mayor": True,
                "activo": True,
            }
            created_indicator = await admin.post(
                f"{_CATALOG}/indicators",
                json=indicator_payload,
                headers=headers,
            )
            assert created_indicator.status_code == 201, created_indicator.text
            ids["indicator"] = UUID(created_indicator.json()["id"])
            assert created_indicator.json()["formula_validada"] is True
            unversioned_definition_change = await admin.put(
                f"{_CATALOG}/indicators/{ids['indicator']}",
                json={**indicator_payload, "formula": "EFECTIVO / 10"},
                headers=headers,
            )
            assert unversioned_definition_change.status_code == 409
            assert (
                unversioned_definition_change.json()["error"]["code"]
                == "ADMIN_FINANCIAL_VERSION_REQUIRED"
            )

            created_cluster_concept = await admin.post(
                f"{_CATALOG}/cluster-concepts",
                json={
                    "cluster_id": str(cluster_id),
                    "concepto_financiero_id": str(ids["concept"]),
                    "obligatorio": True,
                },
                headers=headers,
            )
            assert created_cluster_concept.status_code == 201, created_cluster_concept.text
            ids["cluster_concept"] = UUID(created_cluster_concept.json()["id"])

            sector_input_code = concept_payload["codigo"]
            unavailable_global_magnitude = await admin.post(
                f"{_CATALOG}/magnitudes",
                json={
                    "codigo": f"ROADMAP_GLOBAL_{suffix}",
                    "nombre": "No disponible de forma global",
                    "expresion": f"{sector_input_code} + 1",
                    "version": "1.0",
                    "activo": True,
                },
                headers=headers,
            )
            if unavailable_global_magnitude.status_code == 201:
                ids["unavailable_global_magnitude"] = UUID(
                    unavailable_global_magnitude.json()["id"]
                )
            assert unavailable_global_magnitude.status_code == 422
            assert (
                unavailable_global_magnitude.json()["error"]["code"]
                == "ADMIN_FINANCIAL_FORMULA_INVALID"
            )
            scoped_magnitude = await admin.post(
                f"{_CATALOG}/magnitudes",
                json={
                    "cluster_id": str(cluster_id),
                    "codigo": f"ROADMAP_SCOPED_{suffix}",
                    "nombre": "Disponible en el sector",
                    "expresion": f"{sector_input_code} + 1",
                    "version": "1.0",
                    "activo": True,
                },
                headers=headers,
            )
            assert scoped_magnitude.status_code == 201, scoped_magnitude.text
            ids["scoped_magnitude"] = UUID(scoped_magnitude.json()["id"])

            created_cluster_indicator = await admin.post(
                f"{_CATALOG}/cluster-indicators",
                json={
                    "cluster_id": str(cluster_id),
                    "indicador_id": str(ids["indicator"]),
                    "es_principal": True,
                    "activo": True,
                },
                headers=headers,
            )
            assert created_cluster_indicator.status_code == 201, created_cluster_indicator.text
            ids["cluster_indicator"] = UUID(created_cluster_indicator.json()["id"])

            created_benchmark = await admin.post(
                f"{_CATALOG}/benchmarks",
                json={
                    "indicador_id": str(ids["indicator"]),
                    "cluster_id": str(cluster_id),
                    "banda_tamano": "PEQUENA",
                    "periodo_referencia": "2026-01-01",
                    "fuente": "https://example.org/roadmap-benchmark",
                    "cantidad_muestra": 42,
                    "percentil_10": 1,
                    "percentil_25": 2,
                    "percentil_50": 3,
                    "percentil_75": 4,
                    "percentil_90": 5,
                    "activo": True,
                },
                headers=headers,
            )
            assert created_benchmark.status_code == 201, created_benchmark.text
            ids["benchmark"] = UUID(created_benchmark.json()["id"])

            update_concept = await admin.put(
                f"{_CATALOG}/concepts/{ids['concept']}",
                json={**concept_payload, "nombre": "Concepto actualizado"},
                headers=headers,
            )
            assert update_concept.status_code == 200, update_concept.text
            assert update_concept.json()["nombre"] == "Concepto actualizado"

            catalog = await admin.get(_CATALOG)
            assert catalog.status_code == 200

        audit_count = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.auditoria_cambio "
                "WHERE usuario_id=:actor AND tabla_afectada IN "
                "('concepto_financiero','cluster_concepto_financiero','magnitud_derivada',"
                "'indicador','cluster_indicador','benchmark_indicador')"
            ),
            {"actor": admin_id},
        )
        assert audit_count >= 7
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.indicador "
                    "WHERE indicador_id=:id AND formula_validada"
                ),
                {"id": ids["indicator"]},
            )
            == 1
        )
    finally:
        await _cleanup_financial_records(db_session, ids)
        await cleanup_user(db_session, admin_id)


@pytest.mark.asyncio
async def test_financial_benchmark_rejects_bad_percentiles_and_unknown_formula_variables(
    migrated_database: str, db_session: AsyncSession
) -> None:
    _admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    suffix = uuid4().hex[:10].upper()
    try:
        cluster_id = await db_session.scalar(
            text(
                "SELECT cluster_id FROM public.cluster_industria WHERE activo "
                "ORDER BY codigo LIMIT 1"
            )
        )
        indicator_id = await db_session.scalar(
            text(
                "SELECT indicador_id FROM public.indicador WHERE activo AND formula_validada "
                "ORDER BY codigo LIMIT 1"
            )
        )
        assert isinstance(cluster_id, UUID) and isinstance(indicator_id, UUID)
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            await db_session.execute(
                text(
                    "UPDATE public.sesion_usuario SET admin_step_up_at=now() WHERE usuario_id=:id"
                ),
                {"id": _admin_id},
            )
            await db_session.commit()
            headers = {"X-CSRF-Token": csrf}
            unknown_formula = await admin.post(
                f"{_CATALOG}/indicators",
                json={
                    "codigo": f"UNKNOWN_{suffix}",
                    "factor": "LIQUIDEZ",
                    "nombre": "Referencia inexistente",
                    "formula": "VARIABLE_NO_CONFIGURADA + 1",
                    "activo": True,
                },
                headers=headers,
            )
            assert unknown_formula.status_code == 422
            assert unknown_formula.json()["error"]["code"] == "ADMIN_FINANCIAL_FORMULA_INVALID"

            bad_benchmark = await admin.post(
                f"{_CATALOG}/benchmarks",
                json={
                    "indicador_id": str(indicator_id),
                    "cluster_id": str(cluster_id),
                    "banda_tamano": "PEQUENA",
                    "periodo_referencia": "2026-01-01",
                    "fuente": "https://example.org/source",
                    "cantidad_muestra": 12,
                    "percentil_10": 1,
                    "percentil_25": 2,
                    "percentil_50": 3,
                    "percentil_75": 2,
                    "percentil_90": 5,
                    "activo": True,
                },
                headers=headers,
            )
            assert bad_benchmark.status_code == 422

            missing_provenance = await admin.post(
                f"{_CATALOG}/benchmarks",
                json={
                    "indicador_id": str(indicator_id),
                    "cluster_id": str(cluster_id),
                    "banda_tamano": "PEQUENA",
                    "periodo_referencia": "2026-01-01",
                    "fuente": " ",
                    "cantidad_muestra": 12,
                    "percentil_10": 1,
                    "percentil_25": 2,
                    "percentil_50": 3,
                    "percentil_75": 4,
                    "percentil_90": 5,
                    "activo": True,
                },
                headers=headers,
            )
            assert missing_provenance.status_code == 422

        assert (
            await db_session.scalar(
                text("SELECT count(*) FROM public.indicador WHERE codigo=:code"),
                {"code": f"UNKNOWN_{suffix}"},
            )
            == 0
        )
        assert (
            await db_session.scalar(
                text(
                    "SELECT count(*) FROM public.benchmark_indicador "
                    "WHERE periodo_referencia='2026-01-01' AND fuente='https://example.org/source'"
                ),
            )
            == 0
        )
    finally:
        await cleanup_user(db_session, _admin_id)
