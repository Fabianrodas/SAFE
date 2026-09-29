"""Financial indicator benchmark interpolation and date selection."""

from decimal import Decimal

import pytest

from app.modules.finance.comparisons import estimate_percentile


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("10", (Decimal("10.000"), "DENTRO_P10_P90")),
        ("15", (Decimal("17.500"), "DENTRO_P10_P90")),
        ("20", (Decimal("25.000"), "DENTRO_P10_P90")),
        ("101", (None, "POR_ENCIMA_P90")),
        ("1", (None, "POR_DEBAJO_P10")),
    ],
)
def test_estimates_percentile_position_between_validated_markers(value, expected):
    actual = estimate_percentile(
        Decimal(value),
        [Decimal("10"), Decimal("20"), Decimal("40"), Decimal("60"), Decimal("100")],
    )
    assert actual == expected


def test_rejects_unordered_percentile_markers():
    with pytest.raises(ValueError, match="ordered"):
        estimate_percentile(
            Decimal("15"),
            [Decimal("10"), Decimal("20"), Decimal("19"), Decimal("60"), Decimal("100")],
        )


def test_equal_percentile_markers_have_deterministic_rank():
    assert estimate_percentile(
        Decimal("20"),
        [Decimal("10"), Decimal("20"), Decimal("20"), Decimal("20"), Decimal("30")],
    ) == (Decimal("75.000"), "DENTRO_P10_P90")
