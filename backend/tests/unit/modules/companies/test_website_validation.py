"""PROD-18: `sitio_web` se muestra como enlace (también al Admin); solo http(s)."""

import pytest
from pydantic import ValidationError

from app.modules.companies.schemas import CompanyPatchRequest, normalize_company_website


@pytest.mark.parametrize(
    "value",
    [
        "javascript:alert(document.cookie)",
        " JavaScript:alert(1)",
        "data:text/html;base64,PHNjcmlwdD4=",
        "vbscript:msgbox(1)",
        "ftp://example.org",
        "https://user:secret@example.org",
        "//evil.example.org",
        "https://",
        "acme.ec/../x",
    ],
)
def test_rejects_non_web_or_ambiguous_urls(value: str) -> None:
    with pytest.raises(ValueError):
        normalize_company_website(value)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("https://acme.ec", "https://acme.ec"),
        ("  http://acme.ec/contacto  ", "http://acme.ec/contacto"),
        ("www.acme.ec", "https://www.acme.ec"),
        ("acme.com.ec", "https://acme.com.ec"),
        ("", None),
        ("   ", None),
    ],
)
def test_accepts_web_urls_and_adds_https_to_bare_domains(value: str, expected: str | None) -> None:
    assert normalize_company_website(value) == expected


def test_patch_model_applies_the_rule() -> None:
    with pytest.raises(ValidationError):
        CompanyPatchRequest(sitio_web="javascript:alert(1)")
    assert CompanyPatchRequest(sitio_web="acme.ec").sitio_web == "https://acme.ec"
