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
