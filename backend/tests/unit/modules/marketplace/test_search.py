"""Unit rules for marketplace query normalization."""

from app.modules.marketplace.search import MAX_SEARCH_LENGTH, normalize_search_query


def test_search_normalization_is_case_and_accent_insensitive_and_bounded() -> None:
    assert normalize_search_query("  MARÍA   José \n") == "maria jose"
    assert normalize_search_query("ñandú ütil") == "nandu util"
    assert normalize_search_query(None) == ""
    assert len(normalize_search_query("x" * (MAX_SEARCH_LENGTH + 10))) == MAX_SEARCH_LENGTH
