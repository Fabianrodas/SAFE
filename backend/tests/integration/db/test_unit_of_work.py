"""Unit of work: un caso de uso, una transacción, y eventos solo si el commit ocurrió."""

import uuid
from dataclasses import dataclass

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.core.config import Settings
from app.core.events import DomainEvent, EventDispatcher
from app.db.session import create_db_engine, create_session_factory
from app.db.unit_of_work import UnitOfWork

INSERT_LOG = text(
    """
    INSERT INTO public.log_sistema (log_id, accion, modulo)
    VALUES (:log_id, 'TEST_UOW', 'tests')
    """
)
COUNT_LOG = text("SELECT count(*) FROM public.log_sistema WHERE log_id = :log_id")


@dataclass(frozen=True)
class AlgoPaso(DomainEvent):
    referencia: str


@pytest.fixture
def factory_and_engine(migrated_database: str) -> tuple[async_sessionmaker, AsyncEngine]:  # type: ignore[type-arg]
    engine = create_db_engine(Settings(_env_file=None, database_url=migrated_database))
    return create_session_factory(engine), engine


async def count(factory, log_id: uuid.UUID) -> int:  # type: ignore[no-untyped-def]
    async with factory() as session:
        result = await session.execute(COUNT_LOG, {"log_id": log_id})
        return int(result.scalar_one())


async def test_commit_persists_and_publishes_events(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()
    recibidos: list[str] = []
    dispatcher = EventDispatcher()

    async def handler(event: DomainEvent) -> None:
        assert isinstance(event, AlgoPaso)
        recibidos.append(event.referencia)

    dispatcher.subscribe(AlgoPaso, handler)

    try:
        async with UnitOfWork(factory, dispatcher) as uow:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})
            uow.record_event(AlgoPaso(str(log_id)))
            assert recibidos == [], "los eventos no deben salir antes del commit"
            await uow.commit()

        assert recibidos == [str(log_id)]
        assert await count(factory, log_id) == 1
    finally:
        await limpiar(factory, log_id)
        await engine.dispose()


async def test_an_exception_rolls_back_and_discards_events(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    """Un evento publicado tras un rollback anunciaría algo que nunca ocurrió."""
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()
    recibidos: list[str] = []
    dispatcher = EventDispatcher()
    dispatcher.subscribe(AlgoPaso, lambda event: _append(recibidos, event))

    try:
        with pytest.raises(RuntimeError):
            async with UnitOfWork(factory, dispatcher) as uow:
                await uow.session.execute(INSERT_LOG, {"log_id": log_id})
                uow.record_event(AlgoPaso(str(log_id)))
                raise RuntimeError("el caso de uso falló a mitad")

        assert recibidos == []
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
        async with UnitOfWork(factory, EventDispatcher()) as uow:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})

        assert await count(factory, log_id) == 0
    finally:
        await engine.dispose()


async def test_an_explicit_rollback_discards_events(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()
    recibidos: list[str] = []
    dispatcher = EventDispatcher()
    dispatcher.subscribe(AlgoPaso, lambda event: _append(recibidos, event))

    try:
        async with UnitOfWork(factory, dispatcher) as uow:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})
            uow.record_event(AlgoPaso(str(log_id)))
            await uow.rollback()

        assert recibidos == []
        assert await count(factory, log_id) == 0
    finally:
        await engine.dispose()


async def test_a_failing_handler_does_not_undo_the_commit(
    factory_and_engine: tuple[async_sessionmaker, AsyncEngine],  # type: ignore[type-arg]
) -> None:
    factory, engine = factory_and_engine
    log_id = uuid.uuid4()
    dispatcher = EventDispatcher()

    async def revienta(_: DomainEvent) -> None:
        raise RuntimeError("notificación caída")

    dispatcher.subscribe(AlgoPaso, revienta)

    try:
        async with UnitOfWork(factory, dispatcher) as uow:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})
            uow.record_event(AlgoPaso(str(log_id)))
            await uow.commit()

        assert await count(factory, log_id) == 1
    finally:
        await limpiar(factory, log_id)
        await engine.dispose()


async def _append(destino: list[str], event: DomainEvent) -> None:
    assert isinstance(event, AlgoPaso)
    destino.append(event.referencia)


async def limpiar(factory, log_id: uuid.UUID) -> None:  # type: ignore[no-untyped-def]
    async with factory() as session:
        await session.execute(
            text("DELETE FROM public.log_sistema WHERE log_id = :log_id"), {"log_id": log_id}
        )
        await session.commit()
