"""Pruebas de vectores RFC para TOTP/HOTP."""

import base64

import pytest

from app.modules.identity.totp import hotp, valid_totp_step


@pytest.mark.parametrize(
    ("counter", "expected"),
    [(0, "755224"), (1, "287082"), (2, "359152"), (3, "969429"), (4, "338314")],
)
def test_hotp_matches_rfc_4226_vectors(counter: int, expected: str) -> None:
    secret = base64.b32encode(b"12345678901234567890").decode("ascii").rstrip("=")
    assert hotp(secret, counter) == expected


def test_totp_accepts_only_current_step_and_one_step_clock_drift() -> None:
    secret = base64.b32encode(b"12345678901234567890").decode("ascii").rstrip("=")
    code = hotp(secret, 100)
    assert valid_totp_step(secret, code, now=100 * 30 + 0.5) == 100
    assert valid_totp_step(secret, code, now=101 * 30 + 0.5) == 100
    assert valid_totp_step(secret, code, now=102 * 30 + 0.5) is None
    assert valid_totp_step(secret, "12345", now=100 * 30) is None
