"""El log estructurado debe ser correlacionable y no puede filtrar datos sensibles."""

import json
import logging

import pytest

from app.core.logging import JsonFormatter
from app.core.redaction import redact
from app.core.request_context import request_id_context


def format_record(**extra: object) -> dict[str, object]:
    record = logging.LogRecord(
        name="app.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="mensaje de prueba",
        args=(),
        exc_info=None,
    )
    for key, value in extra.items():
        setattr(record, key, value)
    payload = json.loads(JsonFormatter().format(record))
    assert isinstance(payload, dict)
    return payload


def test_record_carries_the_required_observability_fields() -> None:
    payload = format_record(event="request_completed", context={"status": 200, "duration_ms": 12})

    assert payload["level"] == "INFO"
    assert payload["logger"] == "app.test"
    assert payload["message"] == "mensaje de prueba"
    assert payload["event"] == "request_completed"
    assert payload["status"] == 200
    assert payload["duration_ms"] == 12
    assert payload["timestamp"].endswith("+00:00")


def test_record_includes_the_active_request_id() -> None:
    token = request_id_context.set("11111111-1111-1111-1111-111111111111")
    try:
        payload = format_record()
    finally:
        request_id_context.reset(token)

    assert payload["request_id"] == "11111111-1111-1111-1111-111111111111"


def test_exception_class_is_logged_without_the_client_seeing_it() -> None:
    try:
        raise ValueError("detalle interno")
    except ValueError:
        record = logging.LogRecord(
            name="app.test",
            level=logging.ERROR,
            pathname=__file__,
            lineno=1,
            msg="fallo",
            args=(),
            exc_info=True,
        )
        import sys

        record.exc_info = sys.exc_info()
        payload = json.loads(JsonFormatter().format(record))

    assert payload["exception"] == "ValueError"
    assert "detalle interno" not in json.dumps(payload["traceback"])
    assert (
        payload["traceback"][0]["function"]
        == "test_exception_class_is_logged_without_the_client_seeing_it"
    )


@pytest.mark.parametrize(
    "key",
    [
        "password",
        "PASSWORD",
        "contrasena",
        "contrasena_hash",
        "token",
        "token_hash",
        "access_token",
        "authorization",
        "Cookie",
        "set-cookie",
        "client_secret",
        "api_key",
        "numero_tarjeta",
        "cvv",
    ],
)
def test_sensitive_keys_are_redacted(key: str) -> None:
    assert redact({key: "valor-real"})[key] == "***"


def test_redaction_reaches_nested_structures() -> None:
    payload = redact(
        {
            "usuario": {"correo": "a@b.c", "password": "secreta"},  # pragma: allowlist secret
            "sesiones": [{"token": "abc"}, {"ip": "127.0.0.1"}],
            "monto": 10,
        }
    )

    assert payload == {
        "usuario": {"correo": "a@b.c", "password": "***"},
        "sesiones": [{"token": "***"}, {"ip": "127.0.0.1"}],
        "monto": 10,
    }


def test_redaction_survives_a_self_referencing_structure() -> None:
    """Un log jamás debe colgar el proceso por una estructura cíclica."""
    node: dict[str, object] = {"nombre": "raiz"}
    node["hijo"] = node

    assert redact(node)["nombre"] == "raiz"


def test_record_keeps_its_request_id_even_if_formatted_later() -> None:
    """Formatear fuera del contexto del request no debe perder la correlación."""
    from app.core.logging import install_record_factory

    install_record_factory()
    token = request_id_context.set("22222222-2222-2222-2222-222222222222")
    try:
        record = logging.getLogger("app.test").makeRecord(
            "app.test", logging.INFO, __file__, 1, "dentro del request", (), None
        )
    finally:
        request_id_context.reset(token)

    payload = json.loads(JsonFormatter().format(record))
    assert payload["request_id"] == "22222222-2222-2222-2222-222222222222"
