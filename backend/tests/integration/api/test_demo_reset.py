"""Regression coverage for the demo reset and evolving runtime tables."""

from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from scripts.seed_demo import reset_runtime_data


@pytest.mark.asyncio
async def test_reset_runtime_data_clears_company_onboarding(
    db_session: AsyncSession,
) -> None:
    role_id = await db_session.scalar(text("SELECT rol_id FROM public.rol WHERE codigo='EMPRESA'"))
    user_id = await db_session.scalar(
        text(
            "INSERT INTO public.usuario "
            "(rol_id,nombres,apellidos,correo,password_hash) "
            "VALUES (:role,'Prueba','Onboarding',:email,'test-hash') RETURNING usuario_id"
        ),
        {"role": role_id, "email": f"onboarding-{uuid4()}@example.org"},
    )
    await db_session.execute(
        text("INSERT INTO public.onboarding_empresa (usuario_id) VALUES (:user_id)"),
        {"user_id": user_id},
    )
    await db_session.flush()

    await reset_runtime_data(db_session)

    assert await db_session.scalar(text("SELECT count(*) FROM public.onboarding_empresa")) == 0


@pytest.mark.asyncio
async def test_seeded_collaborator_inbox_loads_with_real_categories(
    db_session: AsyncSession,
) -> None:
    """La bandeja del colaborador demo respondía 500 por avisos sembrados con tipo='DEMO'."""
    from app.core.config import Settings
    from app.modules.collaborators.profile import own_collaborator_id
    from app.modules.notifications.collaborator import list_own_notifications
    from scripts.seed_demo import seed

    settings = Settings(
        _env_file=None, mfa_encryption_key="mfa-integration-test-key-with-32-bytes-minimum"
    )
    try:
        await seed(db_session, settings)
        collaborator_user = await db_session.scalar(
            text("SELECT usuario_id FROM public.usuario WHERE correo='colaborador@safe.ec'")
        )
        inbox = await list_own_notifications(
            db_session, await own_collaborator_id(db_session, collaborator_user)
        )
        assert {item.tipo for item in inbox.items} == {
            "NEW_REQUEST",
            "APPOINTMENT_REMINDER",
            "NEW_REVIEW",
        }
        assert inbox.unread_count == 3
    finally:
        await db_session.rollback()
