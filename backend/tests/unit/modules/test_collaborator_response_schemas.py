"""The reject API accepts only a bounded, useful reason."""

import pytest
from pydantic import ValidationError

from app.modules.collaborators.request_schemas import CollaboratorRequestRejectRequest


def test_rejection_reason_is_trimmed_and_accepts_both_length_limits() -> None:
    minimum = " 1234567890 "
    maximum = "x" * 500

    assert CollaboratorRequestRejectRequest(motivo=minimum).motivo == "1234567890"
    assert CollaboratorRequestRejectRequest(motivo=maximum).motivo == maximum


@pytest.mark.parametrize("reason", ["short", " " * 12, "x" * 501])
def test_rejection_reason_rejects_short_blank_or_oversized_values(reason: str) -> None:
    with pytest.raises(ValidationError):
        CollaboratorRequestRejectRequest(motivo=reason)


def test_rejection_reason_rejects_untrusted_extra_fields() -> None:
    with pytest.raises(ValidationError):
        CollaboratorRequestRejectRequest.model_validate(
            {"motivo": "No puedo tomar este caso", "pago_id": "client-controlled"}
        )
