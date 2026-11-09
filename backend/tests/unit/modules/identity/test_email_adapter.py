"""Contrato del sink de correo local y su restricción por entorno."""

import json
from urllib.parse import parse_qs, urlparse

import pytest

from app.core.config import Settings
from app.modules.identity.email import LocalFileEmailAdapter


@pytest.mark.asyncio
async def test_local_sink_writes_verification_link_outside_database(tmp_path) -> None:
    settings = Settings(
        _env_file=None,
        environment="local",
        email_sink_dir=tmp_path,
        frontend_base_url="http://localhost:5173",
    )
    sink = LocalFileEmailAdapter(settings)
    value = "v" * 43

    await sink.send_verification(email="ana@example.org", token=value)

    [message_file] = tmp_path.glob("*.json")
    message = json.loads(message_file.read_text(encoding="utf-8"))
    assert message["to"] == "ana@example.org"
    query = parse_qs(urlparse(message["verification_url"]).query)
    assert query == {"token": [value]}


@pytest.mark.asyncio
async def test_collaborator_activation_token_is_in_fragment_not_query(tmp_path) -> None:
    settings = Settings(
        _env_file=None,
        environment="local",
        email_sink_dir=tmp_path,
        frontend_base_url="http://localhost:5173",
    )
    sink = LocalFileEmailAdapter(settings)
    value = "a" * 43

    await sink.send_collaborator_activation(email="ana@example.org", token=value)

    [message_file] = tmp_path.glob("*.json")
    message = json.loads(message_file.read_text(encoding="utf-8"))
    parsed = urlparse(message["activation_url"])
    assert parsed.path == "/activate-account"
    assert parsed.query == ""
    assert parse_qs(parsed.fragment) == {"token": [value]}


@pytest.mark.asyncio
async def test_local_notification_sink_is_idempotent_across_worker_retries(tmp_path) -> None:
    sink = LocalFileEmailAdapter(
        Settings(_env_file=None, environment="local", email_sink_dir=tmp_path)
    )

    for _ in range(2):
        await sink.send_notification_once(
            email="ana@example.org",
            title="Vence pronto",
            message="Tu obligación vence mañana.",
            idempotency_key="reminder:obligation:email",
        )

    [message_file] = tmp_path.glob("notification-*.json")
    assert json.loads(message_file.read_text(encoding="utf-8")) == {
        "to": "ana@example.org",
        "subject": "Vence pronto",
        "notification": "Tu obligación vence mañana.",
    }


def test_local_sink_cannot_be_enabled_for_production(tmp_path) -> None:
    settings = Settings(
        _env_file=None,
        environment="production",
        payment_provider="NONE",
        email_backend="smtp",
        smtp_host="smtp.example.org",
        email_from="no-reply@example.org",
        database_url="postgresql://safe_app:secret@localhost/safe",
        cors_origins=["https://app.example.org"],
        mfa_encryption_key="test-only-key-that-is-at-least-32-characters-long",
        upload_storage_backend="s3",
        upload_s3_bucket="safe-private-test",
        clamd_host="clamav-test.internal",
        email_sink_dir=tmp_path,
    )

    with pytest.raises(RuntimeError, match="no se puede usar fuera de local/test"):
        LocalFileEmailAdapter(settings)
