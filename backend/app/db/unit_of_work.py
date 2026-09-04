"""Unit of work: un caso de uso, una transacción, y eventos solo si hubo commit.

Existe para que cada dominio no invente su propio manejo de transacción. La
regla que impone es simple y es la que se rompe sola cuando cada endpoint la
escribe a mano: si no hubo commit explícito, se deshace todo, y los eventos
recolectados se publican **después** del commit, nunca antes.
"""

from collections.abc import AsyncIterator
from types import TracebackType
from typing import Self

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.events import DomainEvent, EventDispatcher


class UnitOfWork:
    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        dispatcher: EventDispatcher,
    ) -> None:
        self._session_factory = session_factory
        self._dispatcher = dispatcher
        self._session: AsyncSession | None = None
        self._events: list[DomainEvent] = []
        self.committed = False

    @property
    def session(self) -> AsyncSession:
        if self._session is None:
            raise RuntimeError("UnitOfWork se usa dentro de 'async with'")
        return self._session

    def record_event(self, event: DomainEvent) -> None:
        """Encola un evento. No sale de aquí hasta que el commit tenga éxito."""
        self._events.append(event)

    async def commit(self) -> None:
        await self.session.commit()
        self.committed = True
        pendientes, self._events = self._events, []
        await self._dispatcher.dispatch(pendientes)

    async def rollback(self) -> None:
        await self.session.rollback()
        self._events.clear()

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
            self._events.clear()
            await self.session.close()
            self._session = None


async def get_unit_of_work(request: Request) -> AsyncIterator[UnitOfWork]:
    """Dependencia FastAPI: un unit of work por request.

    Los casos de uso de los dominios posteriores dependen de esto en vez de
    abrir sesiones por su cuenta, para que la regla de commit y publicación de
    eventos sea la misma en toda la aplicación.
    """
    factory: async_sessionmaker[AsyncSession] | None = getattr(
        request.app.state, "session_factory", None
    )
    if factory is None:
        raise RuntimeError("La aplicación se inició sin base de datos configurada")

    dispatcher: EventDispatcher = request.app.state.event_dispatcher
    async with UnitOfWork(factory, dispatcher) as uow:
        yield uow
