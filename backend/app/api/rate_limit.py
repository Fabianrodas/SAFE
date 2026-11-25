"""IP cliente tras el proxy de confianza y throttling global por IP (PROD-15 / D64).

Topología D64: Caddy es el único reverse proxy y la API corre como un solo
proceso. Por eso el limitador vive en memoria del proceso; con varios workers o
réplicas cada uno contaría por separado y habría que mover el contador a un
almacén compartido (reabrir D64).
"""

import ipaddress
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable, MutableMapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.core.errors import error_response

Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]
ASGIApp = Callable[[Scope, Receive, Send], Awaitable[None]]
IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network


def _parse_ip(value: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        return ipaddress.ip_address(value.strip())
    except ValueError:
        return None


def resolve_client_ip(
    peer: str | None, forwarded_for: str | None, trusted: Sequence[IPNetwork]
) -> str | None:
    """Devuelve la IP cliente efectiva.

    Solo si el par directo es un proxy de confianza se lee `X-Forwarded-For`,
    recorriéndolo desde la derecha (lo que añadió nuestro proxy) y devolviendo la
    primera dirección no confiable. Cualquier entrada inválida detiene la lectura
    y se conserva el par: una cabecera manipulada nunca elige la IP.
    """

    peer_ip = _parse_ip(peer) if peer else None
    if peer_ip is None or not trusted or not forwarded_for:
        return peer
    if not any(peer_ip in network for network in trusted):
        return peer
    for raw in reversed(forwarded_for.split(",")):
        candidate = _parse_ip(raw)
        if candidate is None:
            return peer
        if not any(candidate in network for network in trusted):
            return str(candidate)
    return peer


class TrustedProxyMiddleware:
    """Reescribe `scope["client"]` con la IP real cuando el par es de confianza.

    Todo el código que lee `request.client.host` (auditoría, sesiones, login)
    obtiene así la IP correcta sin conocer la topología.
    """

    def __init__(self, app: ASGIApp, *, trusted_proxies: Sequence[IPNetwork]) -> None:
        self.app = app
        self.trusted = tuple(trusted_proxies)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and self.trusted and scope.get("client"):
            forwarded = None
            for name, value in scope.get("headers", []):
                if name == b"x-forwarded-for":
                    # Varias cabeceras equivalen a una lista separada por comas.
                    text = value.decode("latin-1")
                    forwarded = text if forwarded is None else f"{forwarded},{text}"
            host, port = scope["client"]
            client_ip = resolve_client_ip(host, forwarded, self.trusted)
            if client_ip != host:
                scope = dict(scope)
                scope["client"] = (client_ip, port)
        await self.app(scope, receive, send)


@dataclass(frozen=True)
class RateDecision:
    allowed: bool
    retry_after: int


class FixedWindowRateLimiter:
    """Contador por clave en ventanas fijas, con memoria acotada (LRU)."""

    def __init__(
        self,
        *,
        limit: int,
        window_seconds: int = 60,
        max_keys: int = 100_000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self.clock = clock
        self._buckets: OrderedDict[str, tuple[int, int]] = OrderedDict()

    def __len__(self) -> int:
        return len(self._buckets)

    def hit(self, key: str) -> RateDecision:
        now = self.clock()
        window = int(now // self.window_seconds)
        current_window, count = self._buckets.pop(key, (window, 0))
        if current_window != window:
            count = 0
        count += 1
        self._buckets[key] = (window, count)
        while len(self._buckets) > self.max_keys:
            self._buckets.popitem(last=False)
        if count <= self.limit:
            return RateDecision(True, 0)
        retry_after = max(1, int((window + 1) * self.window_seconds - now + 0.999))
        return RateDecision(False, min(retry_after, self.window_seconds))


class GlobalRateLimitMiddleware:
    """Limita solicitudes por IP en la API; health y métricas quedan exentas."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        api_prefix: str,
        limit_per_minute: int,
        exempt_prefixes: Sequence[str] = (),
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.app = app
        self.api_prefix = api_prefix
        self.exempt_prefixes = tuple(exempt_prefixes)
        self.limiter = (
            FixedWindowRateLimiter(limit=limit_per_minute, clock=clock)
            if limit_per_minute > 0
            else None
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if (
            self.limiter is None
            or scope["type"] != "http"
            or scope.get("method") == "OPTIONS"
            or not path.startswith(self.api_prefix)
            or path.startswith(self.exempt_prefixes)
        ):
            await self.app(scope, receive, send)
            return
        client = scope.get("client")
        decision = self.limiter.hit(client[0] if client else "unknown")
        if decision.allowed:
            await self.app(scope, receive, send)
            return
        response = error_response(
            429, "RATE_LIMITED", "Demasiadas solicitudes. Intenta nuevamente en unos segundos."
        )
        response.headers["Retry-After"] = str(decision.retry_after)
        await response(scope, receive, send)
