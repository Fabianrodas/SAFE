import pytest
from pydantic import ValidationError

from app.modules.public_contact.requests import PublicContactInput, payload_digest


def payload(**overrides: object) -> dict[str, object]:
    values: dict[str, object] = {
        "nombres": " María ",
        "apellidos": " Cedeño ",
        "empresa": " Mi Empresa S.A. ",
        "correo": " MARIA@EMPRESA.EC ",
        "intereses": ["Declaraciones del SRI", "Otro"],
        "mensaje": " Quiero conocer los planes. ",
        "documento_privacidad_id": "00000000-0000-4000-8000-000000000002",
        "consentimiento_privacidad": True,
    }
    values.update(overrides)
    return values


def test_contact_request_normalizes_personal_data_and_email() -> None:
    request = PublicContactInput.model_validate(payload())

    assert request.nombres == "María"
    assert request.empresa == "Mi Empresa S.A."
    assert request.correo == "maria@empresa.ec"
    assert request.mensaje == "Quiero conocer los planes."


@pytest.mark.parametrize(
    "overrides",
    [
        {"consentimiento_privacidad": False},
        {"correo": "no-es-un-correo"},
        {"intereses": ["Inventado"]},
        {"nombres": "   "},
    ],
)
def test_contact_request_rejects_invalid_or_unconsented_data(
    overrides: dict[str, object],
) -> None:
    with pytest.raises(ValidationError):
        PublicContactInput.model_validate(payload(**overrides))


def test_payload_digest_is_stable_and_detects_a_changed_payload() -> None:
    first = PublicContactInput.model_validate(payload())
    same = PublicContactInput.model_validate(payload(correo="maria@empresa.ec"))
    changed = PublicContactInput.model_validate(payload(mensaje="Quiero otra demo."))

    assert payload_digest(first) == payload_digest(same)
    assert payload_digest(first) != payload_digest(changed)
