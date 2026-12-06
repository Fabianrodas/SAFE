"""Admin master catalogs persist, audit, and feed active consumer catalogs."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.marketplace.search import _specialties
from tests.conftest import api_client
from tests.integration.api.test_admin_normative import _admin_context
from tests.integration.api.test_admin_plans import _login_admin

_MASTER = "/api/v1/admin/master-catalog"


@pytest.mark.asyncio
async def test_master_catalog_create_update_audit_and_company_consumption(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, _secret, settings = await _admin_context(migrated_database, db_session)
    suffix = uuid4().hex[:10].upper()
    ids: dict[str, UUID] = {}
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, _secret)
            headers = {"X-CSRF-Token": csrf}
            payload = {
                "codigo": f"ROADMAP_{suffix}",
                "nombre": "Sector de prueba",
                "descripcion": "Temporal",
                "activo": True,
            }
            created = await admin.post(f"{_MASTER}/clusters", json=payload, headers=headers)
            assert created.status_code == 201, created.text
            ids["cluster"] = UUID(created.json()["id"])

            reloaded = await admin.get(_MASTER)
            assert reloaded.status_code == 200, reloaded.text
            assert any(item["id"] == str(ids["cluster"]) for item in reloaded.json()["clusters"])
            financial = await admin.get("/api/v1/admin/financial-catalog")
            assert any(item["id"] == str(ids["cluster"]) for item in financial.json()["clusters"])

            updated = await admin.put(
                f"{_MASTER}/clusters/{ids['cluster']}",
                json={**payload, "nombre": "Sector desactivado", "activo": False},
                headers=headers,
            )
            assert updated.status_code == 200, updated.text
            assert updated.json()["activo"] is False
            refreshed = await admin.get(_MASTER)
            row = next(
                item for item in refreshed.json()["clusters"] if item["id"] == str(ids["cluster"])
            )
            assert row["nombre"] == "Sector desactivado"
            assert row["activo"] is False
            assert any(
                item["registro_id"] == str(ids["cluster"]) for item in refreshed.json()["audits"]
            )

            activity = await admin.post(
                f"{_MASTER}/activities",
                json={
                    "codigo_ciiu": f"T{suffix}",
                    "nombre": "Actividad administrada",
                    "activo": True,
                },
                headers=headers,
            )
            structure = await admin.post(
                f"{_MASTER}/structures",
                json={
                    "codigo": f"S{suffix}",
                    "nombre": "Estructura administrada",
                    "tipo_persona": "JURIDICA",
                    "activo": True,
                },
                headers=headers,
            )
            taxpayer = await admin.post(
                f"{_MASTER}/taxpayer-types",
                json={
                    "codigo": f"T{suffix}",
                    "nombre": "Contribuyente administrado",
                    "tipo_persona": "JURIDICA",
                    "regimen_tributario": "GENERAL",
                    "activo": True,
                },
                headers=headers,
            )
            specialty = await admin.post(
                f"{_MASTER}/specialties",
                json={
                    "codigo": f"ESP_{suffix}",
                    "nombre": "Especialidad administrada",
                    "categoria": "Prueba",
                    "activo": True,
                },
                headers=headers,
            )
            for key, response in (
                ("activity", activity),
                ("structure", structure),
                ("taxpayer", taxpayer),
                ("specialty", specialty),
            ):
                assert response.status_code == 201, response.text
                ids[key] = UUID(response.json()["id"])

            onboarding = await admin.get("/api/v1/catalogs/company-onboarding")
            assert onboarding.status_code == 200
            assert any(
                item["id"] == str(ids["activity"])
                for item in onboarding.json()["actividades_economicas"]
            )
            assert any(
                item["id"] == str(ids["structure"])
                for item in onboarding.json()["estructuras_societarias"]
            )
            assert any(
                item["id"] == str(ids["taxpayer"])
                for item in onboarding.json()["tipos_contribuyente"]
            )
            marketplace = await _specialties(db_session)
            assert any(item.id == ids["specialty"] for item in marketplace)

            stale = await admin.put(
                f"{_MASTER}/clusters/{ids['cluster']}",
                json={**payload, "expected_updated_at": created.json()["updated_at"]},
                headers=headers,
            )
            assert stale.status_code == 409
            assert stale.json()["error"]["code"] == "ADMIN_MASTER_CATALOG_STALE"
    finally:
        if ids:
            await db_session.execute(
                text(
                    "DELETE FROM public.auditoria_cambio "
                    "WHERE registro_id=ANY(CAST(:ids AS uuid[]))"
                ),
                {"ids": list(ids.values())},
            )
            for table, key, id_col in (
                ("actividad_economica", "activity", "actividad_economica_id"),
                ("estructura_societaria", "structure", "estructura_societaria_id"),
                ("tipo_contribuyente", "taxpayer", "tipo_contribuyente_id"),
                ("especialidad_profesional", "specialty", "especialidad_id"),
                ("cluster_industria", "cluster", "cluster_id"),
            ):
                if key in ids:
                    await db_session.execute(
                        text(f"DELETE FROM public.{table} WHERE {id_col}=:id"),  # noqa: S608 - test cleanup uses a fixed table allowlist.
                        {"id": ids[key]},
                    )
            await db_session.commit()
        from tests.integration.api.test_auth_sessions import cleanup_user

        await cleanup_user(db_session, admin_id)
