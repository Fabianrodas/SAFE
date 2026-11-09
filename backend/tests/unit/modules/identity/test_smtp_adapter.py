"""D07: adaptador SMTP genérico configurable por entorno."""

from email.message import EmailMessage

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.modules.identity import email as email_module
from app.modules.identity.email import LocalFileEmailAdapter, SmtpEmailAdapter, build_email_adapter

SMTP = {
    "email_backend": "smtp",
    "smtp_host": "smtp.example.org",
    "smtp_port": 587,
    "smtp_username": "safe@example.org",
    "smtp_password": "app-password",
    "email_from": "SAFE <no-reply@example.org>",
    "frontend_base_url": "https://app.example.org",
}


class FakeSMTP:
    instances: list["FakeSMTP"] = []

    def __init__(self, host: str, port: int, timeout: float, **kwargs: object) -> None:
        self.host, self.port, self.timeout, self.kwargs = host, port, timeout, kwargs
        self.started_tls = False
        self.logged_in: tuple[str, str] | None = None
        self.sent: list[EmailMessage] = []
        FakeSMTP.instances.append(self)

    def __enter__(self) -> "FakeSMTP":
        return self

    def __exit__(self, *args: object) -> None:
        return None

    def starttls(self, context: object = None) -> None:
        self.started_tls = True

    def login(self, user: str, password: str) -> None:
        self.logged_in = (user, password)

    def send_message(self, message: EmailMessage) -> None:
        self.sent.append(message)


@pytest.fixture(autouse=True)
def fake_smtp(monkeypatch: pytest.MonkeyPatch) -> None:
    FakeSMTP.instances = []
    monkeypatch.setattr(email_module.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(email_module.smtplib, "SMTP_SSL", FakeSMTP)


@pytest.mark.asyncio
async def test_verification_mail_uses_starttls_login_and_the_configured_sender() -> None:
    adapter = SmtpEmailAdapter(Settings(_env_file=None, **SMTP))  # type: ignore[arg-type]
    await adapter.send_verification(email="ana@example.org", token="tok-123")  # noqa: S106

    server = FakeSMTP.instances[0]
    assert (server.host, server.port) == ("smtp.example.org", 587)
    assert server.started_tls is True
    assert server.logged_in == ("safe@example.org", "app-password")
    message = server.sent[0]
    assert message["To"] == "ana@example.org"
    assert message["From"] == "SAFE <no-reply@example.org>"
    assert message["Subject"] == "Verifica tu correo de SAFE"
    body = message.get_content()
    assert "https://app.example.org/signup?token=tok-123" in body


@pytest.mark.asyncio
async def test_notification_once_sets_a_stable_message_id_for_retries() -> None:
    adapter = SmtpEmailAdapter(Settings(_env_file=None, **SMTP))  # type: ignore[arg-type]
    for _ in range(2):
        await adapter.send_notification_once(
            email="ana@example.org", title="Resumen", message="Hola", idempotency_key="digest:1"
        )
    ids = {server.sent[0]["Message-ID"] for server in FakeSMTP.instances}
    assert len(ids) == 1 and next(iter(ids)).endswith("@example.org>")


@pytest.mark.asyncio
async def test_ssl_mode_uses_implicit_tls_without_starttls() -> None:
    settings = Settings(_env_file=None, **(SMTP | {"smtp_port": 465, "smtp_security": "ssl"}))  # type: ignore[arg-type]
    await SmtpEmailAdapter(settings).send_password_reset(email="ana@example.org", token="t")  # noqa: S106
    assert FakeSMTP.instances[0].started_tls is False
    assert FakeSMTP.instances[0].port == 465


def test_factory_picks_the_backend_and_deployments_require_smtp() -> None:
    assert isinstance(build_email_adapter(Settings(_env_file=None)), LocalFileEmailAdapter)
    assert isinstance(
        build_email_adapter(Settings(_env_file=None, **SMTP)),  # type: ignore[arg-type]
        SmtpEmailAdapter,
    )
    production = {
        "_env_file": None,
        "environment": "production",
        "database_url": "postgresql://safe_app:x@db:5432/safe",
        "cors_origins": ["https://app.safe.ec"],
        "mfa_encryption_key": "test-only-key-that-is-at-least-32-characters-long",
        "upload_storage_backend": "s3",
        "upload_s3_bucket": "safe-private-test",
        "clamd_host": "clamav-test.internal",
        "payment_provider": "NONE",
    }
    with pytest.raises(ValidationError, match="SAFE_EMAIL_BACKEND"):
        Settings(**production)  # type: ignore[arg-type]
    with pytest.raises(ValidationError, match="smtp_security"):
        Settings(**(production | SMTP | {"smtp_security": "none"}))  # type: ignore[arg-type]
    assert isinstance(
        build_email_adapter(Settings(**(production | SMTP))),  # type: ignore[arg-type]
        SmtpEmailAdapter,
    )


def test_smtp_requires_host_and_sender() -> None:
    with pytest.raises(ValidationError, match="SAFE_SMTP_HOST"):
        Settings(_env_file=None, email_backend="smtp", email_from="a@b.c")  # type: ignore[arg-type]
    with pytest.raises(ValidationError, match="SAFE_EMAIL_FROM"):
        Settings(_env_file=None, email_backend="smtp", smtp_host="smtp.example.org")  # type: ignore[arg-type]
