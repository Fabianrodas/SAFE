from decimal import Decimal

import pytest

from app.modules.marketplace.payments import (
    marketplace_mock_checkout_enabled,
    split_marketplace_amount,
)


def test_marketplace_split_uses_decimal_and_zero_rate_without_float_rounding() -> None:
    commission, professional_net = split_marketplace_amount(Decimal("67.25"), Decimal("0.00"))

    assert commission == Decimal("0.00")
    assert professional_net == Decimal("67.25")


def test_marketplace_split_rounds_commission_half_up_to_usd_cents() -> None:
    commission, professional_net = split_marketplace_amount(Decimal("0.05"), Decimal("10.00"))

    assert commission == Decimal("0.01")
    assert professional_net == Decimal("0.04")


@pytest.mark.parametrize("environment", ["local", "test"])
def test_mock_checkout_is_enabled_only_for_local_test_environments(environment: str) -> None:
    assert marketplace_mock_checkout_enabled(environment) is True


@pytest.mark.parametrize("environment", ["staging", "production", "unknown"])
def test_mock_checkout_is_disabled_outside_local_test_environments(environment: str) -> None:
    assert marketplace_mock_checkout_enabled(environment) is False


def test_mock_checkout_is_disabled_when_no_payment_provider_is_selected() -> None:
    assert marketplace_mock_checkout_enabled("local", "NONE") is False
    assert marketplace_mock_checkout_enabled("test", "NONE") is False


@pytest.mark.parametrize(
    ("gross", "rate"),
    [
        (Decimal("-0.01"), Decimal("0.00")),
        (Decimal("1.00"), Decimal("-0.01")),
        (Decimal("1.00"), Decimal("100.01")),
    ],
)
def test_marketplace_split_rejects_amounts_and_rates_outside_domain(
    gross: Decimal, rate: Decimal
) -> None:
    with pytest.raises(ValueError):
        split_marketplace_amount(gross, rate)
