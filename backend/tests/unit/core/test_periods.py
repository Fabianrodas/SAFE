from datetime import date

from app.core.periods import inicio_de, meses_de, un_anio_antes


def test_each_view_covers_the_expected_months() -> None:
    corte = date(2026, 11, 1)
    assert meses_de("MES", corte) == [corte]
    assert meses_de("YTD", corte)[0] == date(2026, 1, 1)
    assert len(meses_de("YTD", corte)) == 11
    assert meses_de("MAT", corte)[0] == date(2025, 12, 1)
    assert len(meses_de("MAT", corte)) == 12


def test_january_and_year_crossing() -> None:
    corte = date(2027, 1, 1)
    assert meses_de("YTD", corte) == [corte]
    assert inicio_de("MAT", corte) == date(2026, 2, 1)
    assert meses_de("MAT", date(2026, 12, 1))[0] == date(2026, 1, 1)


def test_one_year_earlier_handles_leap_day() -> None:
    assert un_anio_antes(date(2028, 2, 29)) == date(2027, 2, 28)
    assert un_anio_antes(date(2026, 12, 16)) == date(2025, 12, 16)
