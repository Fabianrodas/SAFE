"""Eventos de dominio en proceso.

Un evento describe algo que **ya pasó**, así que se publica después del commit.
Publicarlo antes anunciaría un hecho que un rollback podría deshacer, y ese
error es imposible de rastrear una vez que el correo ya salió.

Por la misma razón, un handler que falla no puede propagar: los datos están
comprometidos y no hay nada que deshacer. Se registra y se sigue con el resto.
Los efectos que deban sobrevivir a una caída del proceso necesitan outbox, que
es trabajo de `PROD-09`; esta pieza es el punto de extensión para llegar ahí sin
que cada dominio invente su propio mecanismo.
"""

import logging
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass

logger = logging.getLogger("app.events")


@dataclass(frozen=True)
class DomainEvent:
    """Base de todos los eventos. Inmutable: un hecho no se edita."""


EventHandler = Callable[[DomainEvent], Awaitable[None]]


class EventDispatcher:
    def __init__(self) -> None:
        self._handlers: dict[type[DomainEvent], list[EventHandler]] = {}

    def subscribe(self, event_type: type[DomainEvent], handler: EventHandler) -> None:
        self._handlers.setdefault(event_type, []).append(handler)

    async def dispatch(self, events: Iterable[DomainEvent]) -> None:
        for event in events:
            for handler in self._handlers.get(type(event), ()):
                try:
                    await handler(event)
                except Exception:
                    logger.error(
                        "un handler de evento falló después del commit",
                        extra={
                            "event": "event_handler_failed",
                            "context": {
                                "domain_event": type(event).__name__,
                                "handler": getattr(handler, "__name__", repr(handler)),
                            },
                        },
                        exc_info=True,
                    )
