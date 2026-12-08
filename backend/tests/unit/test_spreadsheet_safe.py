import pytest

from app.api.v1.cash_flow import spreadsheet_safe


@pytest.mark.parametrize("value", ["=HYPERLINK(1)", "+1", "-1+2", "@SUM(A1)", "\tx", "\rx"])
def test_formula_like_text_is_neutralized(value: str) -> None:
    assert spreadsheet_safe(value) == f"'{value}"


@pytest.mark.parametrize("value", ["Pago de arriendo", "", "IVA 15%"])
def test_plain_text_is_kept(value: str) -> None:
    assert spreadsheet_safe(value) == value
