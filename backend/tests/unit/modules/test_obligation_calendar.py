"""Tax filing cycles and business-day adjustments remain date- and source-aware."""

from datetime import date

import pytest

from app.modules.obligations.calendar import (
    compute_obligation_deadline,
    fiscal_periods,
)


@pytest.mark.parametrize(
    ("periodicity", "period_end", "expected"),
    [
        (
            "MENSUAL",
            date(2026, 2, 1),
            [(date(2026, 1, 1), date(2026, 1, 31)), (date(2026, 2, 1), date(2026, 2, 28))],
        ),
        (
            "SEMESTRAL",
            date(2026, 12, 1),
            [(date(2026, 1, 1), date(2026, 6, 30)), (date(2026, 7, 1), date(2026, 12, 31))],
        ),
        ("ANUAL", date(2026, 12, 1), [(date(2026, 1, 1), date(2026, 12, 31))]),
    ],
)
def test_fiscal_periods_align_cycles_and_boundaries(
    periodicity: str, period_end: date, expected: list[tuple[date, date]]
) -> None:
    assert fiscal_periods(date(2026, 1, 1), period_end, periodicity) == expected


def test_fiscal_periods_include_year_transition_and_clip_to_requested_months() -> None:
    periods = fiscal_periods(date(2026, 7, 1), date(2027, 1, 1), "SEMESTRAL")

    assert periods == [
        (date(2026, 7, 1), date(2026, 12, 31)),
        (date(2027, 1, 1), date(2027, 6, 30)),
    ]


@pytest.fixture
def digit_days() -> dict[str, int]:
    return {
        "0": 28,
        "1": 10,
        "2": 12,
        "3": 14,
        "4": 16,
        "5": 18,
        "6": 20,
        "7": 22,
        "8": 24,
        "9": 26,
    }


@pytest.fixture
def calendar_2026() -> dict[str, object]:
    return {
        "version": "2026.1",
        "desde": "2026-01-01",
        "hasta": "2027-05-31",
        "feriados_nacionales": [],
        "feriados_locales": {"GUAYAS|GUAYAQUIL": []},
        "localidades_cubiertas": ["GUAYAS|GUAYAQUIL"],
    }


def test_iva_rimpe_semester_filing_on_saturday_moves_to_next_business_day(
    digit_days: dict[str, int], calendar_2026: dict[str, object]
) -> None:
    result = compute_obligation_deadline(
        period_start=date(2026, 1, 1),
        periodicity="SEMESTRAL",
        formula="FECHA_SEMESTRAL_IVA_RIMPE",
        ninth_digit=5,
        day_table=digit_days,
        holiday_calendar=calendar_2026,
        province="Guayas",
        city="Guayaquil",
    )

    assert result.status == "CALCULADA"
    assert result.period_end == date(2026, 6, 30)
    assert result.unadjusted_due_date == date(2026, 7, 18)
    assert result.due_date == date(2026, 7, 20)
    assert result.holiday_calendar_version == "2026.1"
    assert result.adjustment_reason == "FIN_DE_SEMANA"


def test_local_holiday_moves_to_next_business_day(
    digit_days: dict[str, int], calendar_2026: dict[str, object]
) -> None:
    calendar_2026["feriados_locales"] = {"GUAYAS|GUAYAQUIL": ["2026-07-20"]}

    result = compute_obligation_deadline(
        period_start=date(2026, 1, 1),
        periodicity="SEMESTRAL",
        formula="FECHA_SEMESTRAL_IVA_RIMPE",
        ninth_digit=5,
        day_table=digit_days,
        holiday_calendar=calendar_2026,
        province="Guayas",
        city="Guayaquil",
    )

    assert result.due_date == date(2026, 7, 21)
    assert result.adjustment_reason == "FIN_DE_SEMANA_Y_FERIADO_LOCAL"


def test_if_following_business_day_crosses_month_use_last_business_day(
    calendar_2026: dict[str, object],
) -> None:
    result = compute_obligation_deadline(
        period_start=date(2026, 12, 1),
        periodicity="MENSUAL",
        formula="FECHA_MENSUAL_SIGUIENTE_NOVENO_DIGITO",
        ninth_digit=0,
        day_table={"0": 31, **{str(digit): 10 for digit in range(1, 10)}},
        holiday_calendar=calendar_2026,
        province="Guayas",
        city="Guayaquil",
    )

    assert result.unadjusted_due_date == date(2027, 1, 31)
    assert result.due_date == date(2027, 1, 29)
    assert result.adjustment_reason == "TRASLADO_ULTIMO_DIA_HABIL"


@pytest.mark.parametrize(
    ("periodicity", "formula", "period", "digit", "expected"),
    [
        (
            "ANUAL",
            "FECHA_ANUAL_RENTA_SOCIEDAD",
            date(2026, 1, 1),
            1,
            date(2027, 4, 12),
        ),
        (
            "ANUAL",
            "FECHA_ANUAL_RENTA_RIMPE_NATURAL",
            date(2026, 1, 1),
            9,
            date(2027, 5, 26),
        ),
        (
            "SEMESTRAL",
            "FECHA_RETENCIONES_RIMPE_SEMESTRAL",
            date(2026, 7, 1),
            9,
            date(2027, 1, 26),
        ),
    ],
)
def test_supported_fiscal_due_months_follow_profile(
    periodicity: str,
    formula: str,
    period: date,
    digit: int,
    expected: date,
    digit_days: dict[str, int],
    calendar_2026: dict[str, object],
) -> None:
    result = compute_obligation_deadline(
        period_start=period,
        periodicity=periodicity,
        formula=formula,
        ninth_digit=digit,
        day_table=digit_days,
        holiday_calendar=calendar_2026,
        province="Guayas",
        city="Guayaquil",
    )

    assert result.due_date == expected


@pytest.mark.parametrize(
    ("province", "city", "expected_reason"),
    [
        ("Guayas", "Daule", "MISSING_LOCAL_HOLIDAY_COVERAGE"),
        ("", "Guayaquil", "MISSING_LOCALITY"),
    ],
)
def test_missing_local_coverage_is_not_reported_as_calculated(
    province: str,
    city: str,
    expected_reason: str,
    digit_days: dict[str, int],
    calendar_2026: dict[str, object],
) -> None:
    result = compute_obligation_deadline(
        period_start=date(2026, 1, 1),
        periodicity="SEMESTRAL",
        formula="FECHA_SEMESTRAL_IVA_RIMPE",
        ninth_digit=5,
        day_table=digit_days,
        holiday_calendar=calendar_2026,
        province=province,
        city=city,
    )

    assert result.status == "NO_CALCULABLE"
    assert result.reason_code == expected_reason


def test_missing_holiday_calendar_is_not_reported_as_calculated(
    digit_days: dict[str, int],
) -> None:
    result = compute_obligation_deadline(
        period_start=date(2026, 1, 1),
        periodicity="SEMESTRAL",
        formula="FECHA_SEMESTRAL_IVA_RIMPE",
        ninth_digit=5,
        day_table=digit_days,
        holiday_calendar=None,
        province="Guayas",
        city="Guayaquil",
    )

    assert result.status == "NO_CALCULABLE"
    assert result.reason_code == "MISSING_HOLIDAY_CALENDAR"


def test_wrong_formula_or_incomplete_digit_table_is_not_guessed(
    calendar_2026: dict[str, object],
) -> None:
    unsupported = compute_obligation_deadline(
        period_start=date(2026, 1, 1),
        periodicity="SEMESTRAL",
        formula="FECHA_ALGO_NO_REVISADO",
        ninth_digit=9,
        day_table={"9": 26},
        holiday_calendar=calendar_2026,
        province="Guayas",
        city="Guayaquil",
    )
    missing_digit = compute_obligation_deadline(
        period_start=date(2026, 1, 1),
        periodicity="SEMESTRAL",
        formula="FECHA_SEMESTRAL_IVA_RIMPE",
        ninth_digit=9,
        day_table={"9": 26},
        holiday_calendar=calendar_2026,
        province="Guayas",
        city="Guayaquil",
    )

    assert unsupported.reason_code == "DATE_FORMULA_UNSUPPORTED"
    assert missing_digit.reason_code == "MISSING_NORMATIVE_PARAMETER"
