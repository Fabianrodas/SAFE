"""Reusable plan setup for integration tests exercising company access."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.integration.api.test_auth_sessions import create_user


async def create_company_user(session: AsyncSession) -> tuple[UUID, str]:
    user_id, email = await create_user(session)
    await session.execute(
        text(
            "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
            "SELECT :user_id,plan_id,'ACTIVA',CURRENT_DATE,NULL FROM public.plan "
            "WHERE codigo='CORPORATIVO'"
        ),
        {"user_id": user_id},
    )
    await session.commit()
    return user_id, email
