"""Payment-provider boundary; only the mock implementation exists in this phase."""

import secrets
from dataclasses import dataclass
from typing import Protocol

from app.core.errors import UnprocessableError


@dataclass(frozen=True)
class TokenizedCard:
    provider_token: str
    brand: str
    last_four: str


class PaymentGateway(Protocol):
    async def tokenize_card(
        self, *, pan: str, cvc: str, expiration_month: int, expiration_year: int
    ) -> TokenizedCard: ...


class MockPaymentGateway:
    """Return an opaque test token without retaining or logging card details."""

    async def tokenize_card(
        self, *, pan: str, cvc: str, expiration_month: int, expiration_year: int
    ) -> TokenizedCard:
        digits = pan.strip()
        if not digits.isascii() or not digits.isdigit() or not 13 <= len(digits) <= 19:
            raise UnprocessableError(
                "PAYMENT_CARD_INVALID",
                "Revisa los datos de la tarjeta.",
                field_errors={"pan": ["El número de tarjeta no tiene un formato admitido."]},
            )
        if not cvc.isascii() or not cvc.isdigit() or len(cvc) not in (3, 4):
            raise UnprocessableError(
                "PAYMENT_CARD_INVALID",
                "Revisa los datos de la tarjeta.",
                field_errors={"cvc": ["El código de seguridad no tiene un formato admitido."]},
            )
        if not 1 <= expiration_month <= 12 or expiration_year < 2000:
            raise UnprocessableError(
                "PAYMENT_CARD_INVALID",
                "Revisa los datos de la tarjeta.",
                field_errors={"expiracion": ["La fecha de expiración no es válida."]},
            )

        brand = (
            "Visa"
            if digits.startswith("4")
            else "Mastercard"
            if digits.startswith("5")
            else "Tarjeta"
        )
        return TokenizedCard(
            provider_token=f"pm_mock_{secrets.token_urlsafe(32)}",
            brand=brand,
            last_four=digits[-4:],
        )
