from app.core.redaction import redact_text


def test_redact_text_masks_common_inline_credentials() -> None:
    value = "password=hunter2 Authorization: Bearer live-token-value"

    assert redact_text(value) == "password=*** Authorization: ***"
    assert "hunter2" not in redact_text(value)
    assert "live-token-value" not in redact_text(value)


def test_redact_text_masks_signed_url_values_and_jwt() -> None:
    url = "https://safe.example.test/download?X-Amz-Signature=private#access-token"
    jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature-value"

    redacted = redact_text(f"{url} {jwt}")

    assert redacted == "https://safe.example.test/download?***#*** ***"
    assert "private" not in redacted
    assert "signature-value" not in redacted


def test_redact_text_preserves_regular_diagnostic_copy() -> None:
    assert redact_text("No se pudo completar la validacion del catalogo.") == (
        "No se pudo completar la validacion del catalogo."
    )


def test_redact_text_masks_url_userinfo_credentials() -> None:
    value = (
        "Fallo al conectar a postgresql://safe_app:db-clave@db.example.test:5432/safe "
        "y a https://usuario:clave-ficticia@api.example.test/v1/recurso"
    )

    redacted = redact_text(value)

    assert "db-clave" not in redacted
    assert "clave-ficticia" not in redacted
    assert "https://***@api.example.test/v1/recurso" in redacted
    assert "postgresql://***@db.example.test:5432/safe" in redacted


def test_redact_text_keeps_urls_without_credentials() -> None:
    value = "Ver https://api.example.test:8443/v1/recurso para el detalle."

    assert redact_text(value) == value
