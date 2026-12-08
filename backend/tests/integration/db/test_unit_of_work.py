"""Unit of work: un caso de uso, una transacción; sin commit explícito no queda nada."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.core.config import Settings
from app.db.session import create_db_engine, create_session_factory
from app.db.unit_of_work import UnitOfWork

INSERT_LOG = text(
    """
    INSERT INTO public.log_sistema (log_id, accion, modulo)
    VALUES (:log_id, 'TEST_UOW', 'tests')
    """
)
COUNT_LOG = text("SELECT count(*) FROM public.log_sistema WHERE log_id = :log_id")


@pytest.fixture
def factory_and_engine(migrated_database: str) -> tuple[async_sessionmaker, AsyncEngine]:  # type: ignore[type-arg]
    engine = create_db_engine(Settings(_env_file=None, database_url=migrated_database))
    return create_session_factory(engine), engine


async def count(factory, log_id: uuid.UUID) -> int:  # type: ignore[no-untyped-def]
    async with factory() as session:
        result = await session.execute(COUNT_LOG, {"log_id": log_id})
        return int(result.scalar_one())


async def test_commit_persists(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()
    try:
        async with UnitOfWork(factory) as uow:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})
            await uow.commit()

        assert await count(factory, log_id) == 1
    finally:
        await limpiar(factory, log_id)
        await engine.dispose()


async def test_an_exception_rolls_back(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()
    try:
        with pytest.raises(RuntimeError):
            async with UnitOfWork(factory) as uow:
                await uow.session.execute(INSERT_LOG, {"log_id": log_id})
                raise RuntimeError("el caso de uso falló a mitad")

        assert await count(factory, log_id) == 0
    finally:
        await engine.dispose()


async def test_leaving_the_block_without_commit_rolls_back(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    """Olvidar el commit debe perder el trabajo, nunca guardarlo a medias."""
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()

    try:
        async with UnitOfWork(factory) as uow:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})

        assert await count(factory, log_id) == 0
    finally:
        await engine.dispose()


async def test_an_explicit_rollback_discards_the_work(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()
    try:
        async with UnitOfWork(factory) as uow:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})
            await uow.rollback()

        assert await count(factory, log_id) == 0
    finally:
        await engine.dispose()


async def limpiar(factory, log_id: uuid.UUID) -> None:  # type: ignore[no-untyped-def]
    async with factory() as session:
        await session.execute(
            text("DELETE FROM public.log_sistema WHERE log_id = :log_id"), {"log_id": log_id}
        )
        await session.commit()
