"""Admin switch for the health score methodology: step-up, approver and audit."""

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import api_client
from tests.integration.api.test_admin_plans import _admin_context, _login_admin
from tests.integration.api.test_auth_sessions import cleanup_user

_URL = "/api/v1/admin/financial-catalog/health-methodology"


@pytest.mark.asyncio
async def test_admin_validates_methodology_with_approver_and_audit(
    migrated_database: str, db_session: AsyncSession
) -> None:
    admin_id, email, secret, settings = await _admin_context(migrated_database, db_session)
    try:
        async with api_client(settings) as admin:
            csrf = await _login_admin(admin, email, secret)
            initial = await admin.get(_URL)
            missing_csrf = await admin.put(_URL, json={"validada": True, "puntos_amarillo": 60})
            invalid = await admin.put(
                _URL,
                json={"validada": True, "puntos_amarillo": 120},
                headers={"X-CSRF-Token": csrf},
            )
            on = await admin.put(
                _URL,
                json={"validada": True, "puntos_amarillo": 60},
                headers={"X-CSRF-Token": csrf},
            )
            off = await admin.put(
                _URL,
                json={"validada": False, "puntos_amarillo": 60},
                headers={"X-CSRF-Token": csrf},
            )

        assert initial.status_code == 200, initial.text
        assert missing_csrf.status_code == 403
        assert invalid.status_code == 422
        assert on.status_code == 200, on.text
        assert on.json()["validada"] is True
        assert on.json()["version"] == initial.json()["version"] + 1
        assert on.json()["aprobado_por_correo"] == email
        assert on.json()["aprobado_en"] is not None
        assert off.json()["validada"] is False
        assert off.json()["aprobado_por_correo"] is None
        audits = await db_session.scalar(
            text(
                "SELECT count(*) FROM public.auditoria_cambio "
                "WHERE tabla_afectada='metodologia_salud' AND usuario_id=:id"
            ),
            {"id": admin_id},
        )
        assert audits == 2
    finally:
        await db_session.execute(
            text(
                "DELETE FROM public.auditoria_cambio "
                "WHERE tabla_afectada='metodologia_salud' AND usuario_id=:id"
            ),
            {"id": admin_id},
        )
        await db_session.execute(
            text("DELETE FROM public.metodologia_salud WHERE created_by=:id"), {"id": admin_id}
        )
        await db_session.commit()
        await cleanup_user(db_session, admin_id)
