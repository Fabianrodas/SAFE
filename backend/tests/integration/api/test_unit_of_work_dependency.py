"""Un endpoint real usando el unit of work: commit y rollback ante error."""

import uuid
from typing import Annotated

from fastapi import Depends, FastAPI
from sqlalchemy import text

from app.core.config import Settings
from app.db.session import create_db_engine, create_session_factory
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from tests.conftest import api_client

Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]

INSERT_LOG = text(
    """
    INSERT INTO public.log_sistema (log_id, accion, modulo)
    VALUES (:log_id, 'TEST_DEP', 'tests')
    """
)


def build_routes() -> object:
    def configure(app: FastAPI) -> None:
        @app.post("/api/v1/_test/crear/{log_id}")
        async def crear(log_id: uuid.UUID, uow: Uow) -> dict[str, str]:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})
            await uow.commit()
            return {"log_id": str(log_id)}

        @app.post("/api/v1/_test/fallar/{log_id}")
        async def fallar(log_id: uuid.UUID, uow: Uow) -> dict[str, str]:
            await uow.session.execute(INSERT_LOG, {"log_id": log_id})
            raise RuntimeError("el caso de uso falló después de escribir")

    return configure


async def contar(migrated_database: str, log_id: uuid.UUID) -> int:
    engine = create_db_engine(Settings(_env_file=None, database_url=migrated_database))
    try:
        async with create_session_factory(engine)() as session:
            result = await session.execute(
                text("SELECT count(*) FROM public.log_sistema WHERE log_id = :log_id"),
                {"log_id": log_id},
            )
            return int(result.scalar_one())
    finally:
        await engine.dispose()


async def borrar(migrated_database: str, log_id: uuid.UUID) -> None:
    engine = create_db_engine(Settings(_env_file=None, database_url=migrated_database))
    try:
        async with create_session_factory(engine)() as session:
            await session.execute(
                text("DELETE FROM public.log_sistema WHERE log_id = :log_id"), {"log_id": log_id}
            )
            await session.commit()
    finally:
        await engine.dispose()


async def test_endpoint_commits(migrated_database: str) -> None:
    log_id = uuid.uuid4()
    settings = Settings(_env_file=None, database_url=migrated_database)

    try:
        async with api_client(settings, configure=build_routes()) as client:  # type: ignore[arg-type]
            response = await client.post(f"/api/v1/_test/crear/{log_id}")

        assert response.status_code == 200
        assert await contar(migrated_database, log_id) == 1
    finally:
        await borrar(migrated_database, log_id)


async def test_a_failing_endpoint_writes_nothing(
    migrated_database: str,
) -> None:
    log_id = uuid.uuid4()
    settings = Settings(_env_file=None, database_url=migrated_database)

    async with api_client(settings, configure=build_routes()) as client:  # type: ignore[arg-type]
        response = await client.post(f"/api/v1/_test/fallar/{log_id}")

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert await contar(migrated_database, log_id) == 0
