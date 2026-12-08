"""Adaptadores de correo (D07).

`LocalFileEmailAdapter` escribe archivos para inspección manual (solo local/test).
`SmtpEmailAdapter` envía por cualquier proveedor SMTP configurado por entorno.
"""

import asyncio
import hashlib
import json
import os
import smtplib
import ssl
from contextlib import suppress
from email.message import EmailMessage
from email.utils import make_msgid
from typing import Protocol
from urllib.parse import urlencode
from uuid import uuid4

from app.core.config import Settings


class EmailAdapter(Protocol):
    async def send_verification(self, *, email: str, token: str) -> None: ...

    async def send_password_reset(self, *, email: str, token: str) -> None: ...

    async def send_collaborator_activation(self, *, email: str, token: str) -> None: ...

    async def send_notification(self, *, email: str, title: str, message: str) -> None: ...

    async def send_notification_once(
        self, *, email: str, title: str, message: str, idempotency_key: str
    ) -> None: ...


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
            "subject": "Restablece tu contraseña de SAFE",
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


class SmtpEmailAdapter:
    """Envía correos en texto plano por SMTP con TLS (STARTTLS o implícito).

    Entrega al-menos-una-vez: un reintento tras un corte puede reenviar; el
    `Message-ID` estable de `send_notification_once` permite deduplicar en el cliente
    o en el proveedor.
    """

    def __init__(self, settings: Settings) -> None:
        if not settings.smtp_host or not settings.email_from:
            raise RuntimeError("SMTP requiere SAFE_SMTP_HOST y SAFE_EMAIL_FROM.")
        self._host = settings.smtp_host
        self._port = settings.smtp_port
        self._username = settings.smtp_username
        self._password = (
            settings.smtp_password.get_secret_value() if settings.smtp_password else None
        )
        self._security = settings.smtp_security
        self._timeout = settings.smtp_timeout_seconds
        self._sender = settings.email_from
        self._domain = self._sender.rsplit("@", 1)[-1].strip("> ") or "safe.local"
        self._frontend_base_url = settings.frontend_base_url.rstrip("/")

    async def send_verification(self, *, email: str, token: str) -> None:
        link = f"{self._frontend_base_url}/signup?{urlencode({'token': token})}"
        await self._send(
            email,
            "Verifica tu correo de SAFE",
            f"Hola:\n\nConfirma tu correo para activar tu cuenta de SAFE:\n{link}\n\n"
            "Si no creaste una cuenta, ignora este mensaje.",
        )

    async def send_password_reset(self, *, email: str, token: str) -> None:
        link = f"{self._frontend_base_url}/reset-password?{urlencode({'token': token})}"
        await self._send(
            email,
            "Restablece tu contraseña de SAFE",
            f"Hola:\n\nPara elegir una nueva contraseña entra en:\n{link}\n\n"
            "Si no lo pediste, ignora este mensaje; tu contraseña no cambió.",
        )

    async def send_collaborator_activation(self, *, email: str, token: str) -> None:
        link = f"{self._frontend_base_url}/activate-account#{urlencode({'token': token})}"
        await self._send(
            email,
            "Activa tu cuenta de colaborador en SAFE",
            f"Hola:\n\nTu postulación fue aprobada. Activa tu cuenta aquí:\n{link}",
        )

    async def send_notification(self, *, email: str, title: str, message: str) -> None:
        await self._send(email, title, message)

    async def send_notification_once(
        self, *, email: str, title: str, message: str, idempotency_key: str
    ) -> None:
        digest = hashlib.sha256(idempotency_key.encode("utf-8")).hexdigest()[:32]
        await self._send(email, title, message, message_id=f"<{digest}@{self._domain}>")

    async def _send(
        self, recipient: str, subject: str, body: str, *, message_id: str | None = None
    ) -> None:
        message = EmailMessage()
        message["From"] = self._sender
        message["To"] = recipient
        message["Subject"] = subject
        message["Message-ID"] = message_id or make_msgid(domain=self._domain)
        message.set_content(body)
        await asyncio.to_thread(self._deliver, message)

    def _deliver(self, message: EmailMessage) -> None:
        context = ssl.create_default_context()
        if self._security == "ssl":
            client: smtplib.SMTP = smtplib.SMTP_SSL(
                self._host, self._port, timeout=self._timeout, context=context
            )
        else:
            client = smtplib.SMTP(self._host, self._port, timeout=self._timeout)
        with client as server:
            if self._security == "starttls":
                server.starttls(context=context)
            if self._username and self._password:
                server.login(self._username, self._password)
            server.send_message(message)


def build_email_adapter(settings: Settings) -> EmailAdapter | None:
    """Adaptador según configuración; `None` si no hay transporte disponible."""
    backend = settings.effective_email_backend
    if backend == "smtp":
        return SmtpEmailAdapter(settings)
    if backend == "sink":
        return LocalFileEmailAdapter(settings)
    return None
