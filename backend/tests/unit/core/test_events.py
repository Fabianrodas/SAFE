"""El despachador de eventos corre después del commit, así que no puede tumbar la request."""

import logging
from dataclasses import dataclass

import pytest

from app.core.events import DomainEvent, EventDispatcher


@dataclass(frozen=True)
class EmpresaRegistrada(DomainEvent):
    empresa_id: str


@dataclass(frozen=True)
class PagoConfirmado(DomainEvent):
    pago_id: str


async def test_handlers_receive_only_their_event_type() -> None:
    dispatcher = EventDispatcher()
    empresas: list[str] = []
    pagos: list[str] = []

    async def on_empresa(event: DomainEvent) -> None:
        assert isinstance(event, EmpresaRegistrada)
        empresas.append(event.empresa_id)

    async def on_pago(event: DomainEvent) -> None:
        assert isinstance(event, PagoConfirmado)
        pagos.append(event.pago_id)

    dispatcher.subscribe(EmpresaRegistrada, on_empresa)
    dispatcher.subscribe(PagoConfirmado, on_pago)

    await dispatcher.dispatch([EmpresaRegistrada("e-1"), PagoConfirmado("p-1")])

    assert empresas == ["e-1"]
    assert pagos == ["p-1"]


async def test_several_handlers_run_in_subscription_order() -> None:
    dispatcher = EventDispatcher()
    llamadas: list[str] = []

    async def primero(_: DomainEvent) -> None:
        llamadas.append("primero")

    async def segundo(_: DomainEvent) -> None:
        llamadas.append("segundo")

    dispatcher.subscribe(EmpresaRegistrada, primero)
    dispatcher.subscribe(EmpresaRegistrada, segundo)

    await dispatcher.dispatch([EmpresaRegistrada("e-1")])

    assert llamadas == ["primero", "segundo"]


async def test_an_event_without_handlers_is_not_an_error() -> None:
    await EventDispatcher().dispatch([EmpresaRegistrada("e-1")])


async def test_a_failing_handler_does_not_stop_the_rest(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Los datos ya están comprometidos: un efecto secundario roto no puede deshacerlos."""
    dispatcher = EventDispatcher()
    ejecutados: list[str] = []

    async def revienta(_: DomainEvent) -> None:
        raise RuntimeError("el proveedor de correo está caído")

    async def sigue(_: DomainEvent) -> None:
        ejecutados.append("sigue")

    dispatcher.subscribe(EmpresaRegistrada, revienta)
    dispatcher.subscribe(EmpresaRegistrada, sigue)

    caplog.set_level(logging.ERROR)
    await dispatcher.dispatch([EmpresaRegistrada("e-1")])

    assert ejecutados == ["sigue"]
    fallos = [r for r in caplog.records if getattr(r, "event", None) == "event_handler_failed"]
    assert len(fallos) == 1
    assert fallos[0].exc_info is not None
