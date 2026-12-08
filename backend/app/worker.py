"""Proceso de trabajo en segundo plano: ``python -m app.worker``.

Une la outbox de notificaciones con el mantenimiento de Marketplace en un solo proceso, para
que la API no ejecute trabajo periódico (con ``--reload`` se reiniciaría a mitad de una pasada).
"""

import asyncio

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.modules.marketplace.lifecycle import run_marketplace_maintenance
from app.modules.notifications.worker import run


async def _marketplace(
    session_factory: async_sessionmaker[AsyncSession], settings: Settings
) -> None:
    await run_marketplace_maintenance(session_factory, settings.environment)


if __name__ == "__main__":
    asyncio.run(run(periodic=[_marketplace]))
