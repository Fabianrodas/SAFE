"""La sesión asíncrona debe ser transaccional: commit persiste, rollback no deja rastro."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.db.session import create_db_engine, create_session_factory

INSERT_LOG = text(
    """
    INSERT INTO public.log_sistema (log_id, accion, modulo)
    VALUES (:log_id, 'TEST_ACCION', 'tests')
    """
)
COUNT_LOG = text("SELECT count(*) FROM public.log_sistema WHERE log_id = :log_id")


async def test_rollback_leaves_no_trace(db_session: AsyncSession) -> None:
    log_id = uuid.uuid4()

    await db_session.execute(INSERT_LOG, {"log_id": log_id})
    assert (await db_session.execute(COUNT_LOG, {"log_id": log_id})).scalar_one() == 1

    await db_session.rollback()

    assert (await db_session.execute(COUNT_LOG, {"log_id": log_id})).scalar_one() == 0


async def test_commit_persists_across_sessions(migrated_database: str) -> None:
    log_id = uuid.uuid4()
    engine = create_db_engine(Settings(_env_file=None, database_url=migrated_database))
    factory = create_session_factory(engine)
    try:
        async with factory() as writer:
            await writer.execute(INSERT_LOG, {"log_id": log_id})
            await writer.commit()

        async with factory() as reader:
            assert (await reader.execute(COUNT_LOG, {"log_id": log_id})).scalar_one() == 1

        async with factory() as cleaner:
            await cleaner.execute(
                text("DELETE FROM public.log_sistema WHERE log_id = :log_id"), {"log_id": log_id}
            )
            await cleaner.commit()
    finally:
        await engine.dispose()


async def test_database_enforces_its_own_constraints(db_session: AsyncSession) -> None:
    """La DB sigue siendo la última defensa: un FK inválido no pasa."""
    with pytest.raises(IntegrityError):
        await db_session.execute(
            text(
                """
                INSERT INTO public.log_sistema (log_id, usuario_id, accion, modulo)
                VALUES (:log_id, :usuario_id, 'TEST_ACCION', 'tests')
                """
            ),
            {"log_id": uuid.uuid4(), "usuario_id": uuid.uuid4()},
        )
    await db_session.rollback()
