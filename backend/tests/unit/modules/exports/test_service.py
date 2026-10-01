import json

import pytest

from app.core.errors import PayloadTooLargeError
from app.modules.exports.service import MAX_EXPORT_BYTES, encode_export_payload


def test_json_export_preserves_values_as_data_and_enforces_utf8_size_limit() -> None:
    payload = {"kind": "financial", "formula_like_text": "=SUM(A1:A2)"}
    encoded = encode_export_payload(payload)
    assert json.loads(encoded) == payload

    with pytest.raises(PayloadTooLargeError) as error:
        encode_export_payload({"data": "á" * (MAX_EXPORT_BYTES // 2 + 1)})

    assert error.value.code == "EXPORT_RESOURCE_LIMIT"
