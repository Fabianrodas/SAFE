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
