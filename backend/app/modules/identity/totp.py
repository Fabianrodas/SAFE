"""TOTP conforme a RFC 6238 con ventana pequena para desfase de reloj."""

import base64
import hashlib
import hmac
import secrets
import struct
import time

TOTP_PERIOD_SECONDS = 30
TOTP_DIGITS = 6


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def hotp(secret: str, counter: int, *, digits: int = TOTP_DIGITS) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8), casefold=True)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(number % (10**digits)).zfill(digits)


def valid_totp_step(secret: str, code: str, *, now: float | None = None) -> int | None:
    if len(code) != TOTP_DIGITS or not code.isascii() or not code.isdigit():
        return None
    current_step = int((time.time() if now is None else now) // TOTP_PERIOD_SECONDS)
    for candidate_step in (current_step, current_step - 1, current_step + 1):
        if hmac.compare_digest(hotp(secret, candidate_step), code):
            return candidate_step
    return None
