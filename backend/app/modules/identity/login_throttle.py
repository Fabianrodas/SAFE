"""Freno a la fuerza bruta del login (PROD-18).

Cuenta fallos por cuenta (hash del correo normalizado, exista o no, para no
revelar qué correos están registrados) y por IP. Al superar el umbral dentro de
la ventana, el login responde 429 aunque la contraseña sea correcta.

Vive en memoria del proceso: válido con la topología D64 (un solo proceso). Con
varios workers o réplicas hay que moverlo a un almacén compartido (reabrir D64).
"""

import hashlib
import time
from collections import OrderedDict
from collections.abc import Callable


def account_key(email: str) -> str:
    normalized = email.strip().lower()
    return "account:" + hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def ip_key(ip: str | None) -> str:
    return f"ip:{ip or 'unknown'}"


class LoginThrottle:
    def __init__(
        self,
        *,
        max_failures_per_account: int,
        max_failures_per_ip: int,
        window_seconds: int,
        max_keys: int = 100_000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.max_failures_per_account = max_failures_per_account
        self.max_failures_per_ip = max_failures_per_ip
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self.clock = clock
        # clave -> (inicio de la ventana, fallos)
        self._failures: OrderedDict[str, tuple[float, int]] = OrderedDict()

    def _current(self, key: str) -> tuple[float, int] | None:
        entry = self._failures.get(key)
        if entry is None:
            return None
        if self.clock() - entry[0] >= self.window_seconds:
            del self._failures[key]
            return None
        return entry

    def _limit_for(self, key: str) -> int:
        return self.max_failures_per_ip if key.startswith("ip:") else self.max_failures_per_account

    def retry_after(self, *keys: str) -> int | None:
        """Segundos hasta poder reintentar, o `None` si ninguna clave está bloqueada."""
        waits = []
        for key in keys:
            entry = self._current(key)
            if entry is not None and entry[1] >= self._limit_for(key):
                waits.append(max(1, int(entry[0] + self.window_seconds - self.clock() + 0.999)))
        return max(waits) if waits else None

    def register_failure(self, *keys: str) -> None:
        now = self.clock()
        for key in keys:
            entry = self._current(key)
            started, count = entry if entry is not None else (now, 0)
            self._failures.pop(key, None)
            self._failures[key] = (started, count + 1)
        while len(self._failures) > self.max_keys:
            self._failures.popitem(last=False)

    def reset(self, key: str) -> None:
        self._failures.pop(key, None)
