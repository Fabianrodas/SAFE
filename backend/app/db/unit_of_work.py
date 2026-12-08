"""Unit of work: un caso de uso, una transacción.

Existe para que cada dominio no invente su propio manejo de transacción. La
regla que impone es simple y es la que se rompe sola cuando cada endpoint la
escribe a mano: si no hubo commit explícito, se deshace todo. Los efectos que
deben ocurrir después del commit (correos, avisos) van por la outbox, que se
guarda en la misma transacción.
"""

from collections.abc import AsyncIterator
from types import TracebackType
from typing import Self

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker


class UnitOfWork:
    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory
        self._session: AsyncSession | None = None
        self.committed = False

    @property
    def session(self) -> AsyncSession:
        if self._session is None:
            raise RuntimeError("UnitOfWork se usa dentro de 'async with'")
        return self._session

    async def commit(self) -> None:
        await self.session.commit()
        self.committed = True

    async def rollback(self) -> None:
        await self.session.rollback()

    async def __aenter__(self) -> Self:
        self._session = self._session_factory()
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        try:
            if not self.committed:
                # Cubre tanto la excepción como el commit olvidado.
                await self.rollback()
        finally:
            await self.session.close()
            self._session = None


async def get_unit_of_work(request: Request) -> AsyncIterator[UnitOfWork]:
    """Dependencia FastAPI: un unit of work por request."""
    factory: async_sessionmaker[AsyncSession] | None = getattr(
        request.app.state, "session_factory", None
    )
    if factory is None:
        raise RuntimeError("La aplicación se inició sin base de datos configurada")

    async with UnitOfWork(factory) as uow:
        yield uow
