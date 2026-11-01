"""Adapter de correo de desarrollo; el proveedor productivo está diferido (D07)."""

import asyncio
import hashlib
import json
import os
from contextlib import suppress
from typing import Protocol
from urllib.parse import urlencode
from uuid import uuid4

from app.core.config import Settings


class EmailAdapter(Protocol):
    async def send_verification(self, *, email: str, token: str) -> None: ...

    async def send_password_reset(self, *, email: str, token: str) -> None: ...

    async def send_collaborator_activation(self, *, email: str, token: str) -> None: ...

    async def send_notification(self, *, email: str, title: str, message: str) -> None: ...


class LocalFileEmailAdapter:
    """Guarda correos locales para inspección manual, fuera del repositorio."""

    def __init__(self, settings: Settings) -> None:
        if settings.environment not in ("local", "test"):
            raise RuntimeError("El sink local de correo no se puede usar fuera de local/test.")
        self._directory = settings.email_sink_dir
        self._frontend_base_url = settings.frontend_base_url.rstrip("/")

    async def send_verification(self, *, email: str, token: str) -> None:
        query = urlencode({"token": token})
        message = {
            "to": email,
            "subject": "Verifica tu correo de SAFE",
            "verification_url": f"{self._frontend_base_url}/signup?{query}",
        }
        await asyncio.to_thread(self._write_message, message)

    async def send_password_reset(self, *, email: str, token: str) -> None:
        query = urlencode({"token": token})
        message = {
            "to": email,
            "subject": "Restablece tu contrasena de SAFE",
            "password_reset_url": f"{self._frontend_base_url}/reset-password?{query}",
        }
        await asyncio.to_thread(self._write_message, message)

    async def send_collaborator_activation(self, *, email: str, token: str) -> None:
        activation_url = f"{self._frontend_base_url}/activate-account#{urlencode({'token': token})}"
        message = {
            "to": email,
            "subject": "Activa tu cuenta de colaborador en SAFE",
            "activation_url": activation_url,
        }
        await asyncio.to_thread(self._write_message, message)

    async def send_notification(self, *, email: str, title: str, message: str) -> None:
        """Write an optional notification to the local-only email sink (D07 remains open)."""
        await asyncio.to_thread(
            self._write_message,
            {"to": email, "subject": title, "notification": message},
        )

    async def send_notification_once(
        self, *, email: str, title: str, message: str, idempotency_key: str
    ) -> None:
        """Write a notification once, even if a worker retries after a crash."""
        await asyncio.to_thread(
            self._write_message_once,
            {"to": email, "subject": title, "notification": message},
            idempotency_key,
        )

    def _write_message(self, message: dict[str, str]) -> None:
        self._directory.mkdir(parents=True, exist_ok=True)
        destination = self._directory / f"{uuid4()}.json"
        with destination.open("x", encoding="utf-8") as output:
            json.dump(message, output, ensure_ascii=False)

    def _write_message_once(self, message: dict[str, str], idempotency_key: str) -> None:
        self._directory.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()
        destination = self._directory / f"notification-{digest}.json"
        temporary = self._directory / f".{uuid4()}.tmp"
        try:
            with temporary.open("x", encoding="utf-8") as output:
                json.dump(message, output, ensure_ascii=False)
            with suppress(FileExistsError):
                os.link(temporary, destination)
        finally:
            temporary.unlink(missing_ok=True)
