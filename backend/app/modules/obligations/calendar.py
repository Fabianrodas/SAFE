"""Fiscal periods and Ecuadorian business-day deadline calculations.

This module deliberately accepts versioned normative data as input. It does not
guess missing ninth-digit tables, holidays, or local coverage.
"""

import re
import unicodedata
from calendar import monthrange
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

_MONTHLY_FORMULAS = {
    "FECHA_MENSUAL_SIGUIENTE_NOVENO_DIGITO",
    # Keep rules published before the explicit-cycle vocabulary compatible.
    "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)",
}
_SEMESTER_FORMULAS = {
    "FECHA_SEMESTRAL_IVA_RIMPE",
    "FECHA_RETENCIONES_RIMPE_SEMESTRAL",
}
_ANNUAL_FORMULAS = {
    "FECHA_ANUAL_RENTA_SOCIEDAD": 4,
    "FECHA_ANUAL_RENTA_RIMPE_NATURAL": 5,
    "FECHA_ANUAL_RENTA_RIMPE_SOCIEDAD": 4,
    "FECHA_ANUAL_RENTA_RIMPE_NEGOCIO_POPULAR": 5,
}
SUPPORTED_DATE_FORMULAS = frozenset(_MONTHLY_FORMULAS | _SEMESTER_FORMULAS | set(_ANNUAL_FORMULAS))
_DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$", re.ASCII)
_HOLIDAY_PARAMETER_CODE = "CALENDARIO_FERIADOS_EC"


@dataclass(frozen=True)
class DeadlineCalculation:
    status: str
    period_start: date
    period_end: date | None
    unadjusted_due_date: date | None = None
    due_date: date | None = None
    holiday_calendar_version: str | None = None
    adjustment_reason: str | None = None
    reason_code: str | None = None


def _month_start(year: int, month: int) -> date:
    return date(year, month, 1)


def _month_end(year: int, month: int) -> date:
    return date(year, month, monthrange(year, month)[1])


def _add_months(value: date, months: int) -> date:
    absolute_month = (value.year * 12) + value.month - 1 + months
    year, month_index = divmod(absolute_month, 12)
    return date(year, month_index + 1, 1)


def fiscal_periods(start: date, end: date, periodicity: str) -> list[tuple[date, date]]:
    """Return fiscal periods intersecting an inclusive, month-aligned range."""
    if start.day != 1 or end.day != 1 or end < start:
        raise ValueError("INVALID_PERIOD_RANGE")

    if periodicity == "MENSUAL":
        cycle_months = 1
    elif periodicity == "SEMESTRAL":
        cycle_months = 6
    elif periodicity == "ANUAL":
        cycle_months = 12
    else:
        return []

    periods: list[tuple[date, date]] = []
    current_month = start
    seen: set[date] = set()
    while current_month <= end:
        if cycle_months == 1:
            period_start = current_month
        elif cycle_months == 6:
            period_start = date(current_month.year, 1 if current_month.month <= 6 else 7, 1)
        else:
            period_start = date(current_month.year, 1, 1)
        if period_start not in seen:
            period_end = _add_months(period_start, cycle_months) - timedelta(days=1)
            periods.append((period_start, period_end))
            seen.add(period_start)
        current_month = _add_months(current_month, 1)
    return periods


def _normalize_location_part(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    ascii_value = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(ascii_value.upper().split())


def normalize_holiday_location_key(province: str, city: str) -> str:
    """Build the canonical province/city key required by a holiday parameter."""
    return f"{_normalize_location_part(province)}|{_normalize_location_part(city)}"


def _parse_date(value: Any) -> date | None:
    if isinstance(value, date):
        return value
    if not isinstance(value, str) or not _DATE_PATTERN.fullmatch(value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def holiday_calendar_validation_error(
    value: Any,
    *,
    effective_from: date | None = None,
    effective_until: date | None = None,
) -> str | None:
    """Validate a complete, bounded, versioned national/local holiday table."""
    if not isinstance(value, dict):
        return "HOLIDAY_CALENDAR_INVALID"
    version = value.get("version")
    covered_from = _parse_date(value.get("desde"))
    covered_to = _parse_date(value.get("hasta"))
    national_raw = value.get("feriados_nacionales")
    local_raw = value.get("feriados_locales")
    covered_raw = value.get("localidades_cubiertas")
    if (
        not isinstance(version, str)
        or not version.strip()
        or version != version.strip()
        or covered_from is None
        or covered_to is None
        or covered_from > covered_to
        or (effective_from is not None and covered_from != effective_from)
        or (effective_until is not None and covered_to != effective_until)
        or not isinstance(national_raw, list)
        or not isinstance(local_raw, dict)
        or not isinstance(covered_raw, list)
        or not covered_raw
        or any(not isinstance(key, str) for key in covered_raw)
    ):
        return "HOLIDAY_CALENDAR_INVALID"

    if len(covered_raw) != len(set(covered_raw)):
        return "HOLIDAY_CALENDAR_INVALID"
    normalized_covered = {
        normalize_holiday_location_key(*item.split("|", 1)) for item in covered_raw if "|" in item
    }
    if (
        len(normalized_covered) != len(covered_raw)
        or normalized_covered != set(covered_raw)
        or normalized_covered != set(local_raw)
    ):
        return "HOLIDAY_CALENDAR_INVALID"

    for holidays in [national_raw, *local_raw.values()]:
        if not isinstance(holidays, list):
            return "HOLIDAY_CALENDAR_INVALID"
        parsed = [_parse_date(item) for item in holidays]
        if any(item is None or item < covered_from or item > covered_to for item in parsed) or len(
            parsed
        ) != len(set(parsed)):
            return "HOLIDAY_CALENDAR_INVALID"
    return None


def _calendar_data(
    value: Any,
    due_month: date,
    province: str,
    city: str,
) -> tuple[set[date], set[date], str] | str:
    validation_error = holiday_calendar_validation_error(value)
    if validation_error is not None:
        return (
            "MISSING_HOLIDAY_CALENDAR"
            if value is None
            else "HOLIDAY_CALENDAR_INVALID_OR_OUT_OF_RANGE"
        )
    if not isinstance(value, dict):
        return "HOLIDAY_CALENDAR_INVALID_OR_OUT_OF_RANGE"
    version = value.get("version")
    covered_from = _parse_date(value.get("desde"))
    covered_to = _parse_date(value.get("hasta"))
    national_raw = value.get("feriados_nacionales")
    local_raw = value.get("feriados_locales")
    covered_locations = value.get("localidades_cubiertas")
    if (
        not isinstance(version, str)
        or not version.strip()
        or covered_from is None
        or covered_to is None
        or covered_from > due_month
        or covered_to < _month_end(due_month.year, due_month.month)
        or not isinstance(national_raw, list)
        or not isinstance(local_raw, dict)
        or not isinstance(covered_locations, list)
        or any(not isinstance(key, str) for key in covered_locations)
    ):
        return "HOLIDAY_CALENDAR_INVALID_OR_OUT_OF_RANGE"

    location = normalize_holiday_location_key(province, city)
    covered = {_normalize_location_part(str(item)) for item in covered_locations}
    if not _normalize_location_part(province) or not _normalize_location_part(city):
        return "MISSING_LOCALITY"
    if location not in covered or location not in local_raw:
        return "MISSING_LOCAL_HOLIDAY_COVERAGE"

    local_dates_raw = local_raw[location]
    if not isinstance(local_dates_raw, list):
        return "HOLIDAY_CALENDAR_INVALID_OR_OUT_OF_RANGE"
    national_dates = {_parse_date(item) for item in national_raw}
    local_dates = {_parse_date(item) for item in local_dates_raw}
    if None in national_dates or None in local_dates:
        return "HOLIDAY_CALENDAR_INVALID_OR_OUT_OF_RANGE"
    return (
        {item for item in national_dates if item is not None},
        {item for item in local_dates if item is not None},
        version.strip(),
    )


def _valid_day_table(value: Any) -> bool:
    return (
        isinstance(value, dict)
        and set(value) == {str(digit) for digit in range(10)}
        and all(
            isinstance(day, int) and not isinstance(day, bool) and 1 <= day <= 31
            for day in value.values()
        )
    )


def expected_due_month(period_start: date, periodicity: str, formula: str | None) -> date | None:
    """Return the first day of the legally defined due month for a supported formula."""
    if (
        periodicity == "MENSUAL"
        and formula in _MONTHLY_FORMULAS
        or periodicity == "SEMESTRAL"
        and formula in _SEMESTER_FORMULAS
    ):
        months = 1
        annual_month = None
    elif periodicity == "ANUAL" and formula in _ANNUAL_FORMULAS:
        months = 12
        annual_month = _ANNUAL_FORMULAS[str(formula)]
    else:
        return None
    periods = fiscal_periods(period_start, period_start, periodicity)
    if not periods or periods[0][0] != period_start:
        return None
    period_end = periods[0][1]
    if annual_month is not None:
        return date(period_end.year + 1, annual_month, 1)
    return _add_months(period_end, months)


def is_supported_date_formula(formula: str) -> bool:
    """Only exact, reviewed calculation identifiers are executable by the scheduler."""
    return formula.strip() in SUPPORTED_DATE_FORMULAS


def _last_business_day(
    due_month: date,
    national_holidays: set[date],
    local_holidays: set[date],
) -> date:
    candidate = _month_end(due_month.year, due_month.month)
    while candidate.weekday() >= 5 or candidate in national_holidays or candidate in local_holidays:
        candidate -= timedelta(days=1)
    return candidate


def compute_obligation_deadline(
    *,
    period_start: date,
    periodicity: str,
    formula: str | None,
    ninth_digit: int,
    day_table: Any,
    holiday_calendar: Any,
    province: str,
    city: str,
) -> DeadlineCalculation:
    """Return a reviewed-formula deadline, or a stable reason why it is unknown."""
    if not 0 <= ninth_digit <= 9:
        return DeadlineCalculation(
            "NO_CALCULABLE", period_start, None, reason_code="INVALID_NINTH_DIGIT"
        )

    target_month = expected_due_month(period_start, periodicity, formula)
    if target_month is None and formula in _MONTHLY_FORMULAS | _SEMESTER_FORMULAS | set(
        _ANNUAL_FORMULAS
    ):
        return DeadlineCalculation(
            "NO_CALCULABLE", period_start, None, reason_code="FORMULA_PERIODICITY_MISMATCH"
        )
    if target_month is None:
        return DeadlineCalculation(
            "NO_CALCULABLE", period_start, None, reason_code="DATE_FORMULA_UNSUPPORTED"
        )

    periods = fiscal_periods(period_start, period_start, periodicity)
    if not periods or periods[0][0] != period_start:
        return DeadlineCalculation(
            "NO_CALCULABLE", period_start, None, reason_code="INVALID_FISCAL_PERIOD"
        )
    period_end = periods[0][1]

    # Galápagos has a published fixed day, independent of the RUC digit.
    if _normalize_location_part(province) == "GALAPAGOS":
        due_day = 28
    else:
        if not _valid_day_table(day_table):
            return DeadlineCalculation(
                "NO_CALCULABLE", period_start, period_end, reason_code="MISSING_NORMATIVE_PARAMETER"
            )
        due_day = day_table[str(ninth_digit)]
    if due_day > monthrange(target_month.year, target_month.month)[1]:
        return DeadlineCalculation(
            "NO_CALCULABLE", period_start, period_end, reason_code="INVALID_DUE_DAY_PARAMETER"
        )
    unadjusted_due = date(target_month.year, target_month.month, due_day)

    calendar = _calendar_data(holiday_calendar, target_month, province, city)
    if isinstance(calendar, str):
        return DeadlineCalculation(
            "NO_CALCULABLE",
            period_start,
            period_end,
            unadjusted_due_date=unadjusted_due,
            reason_code=calendar,
        )
    national_holidays, local_holidays, version = calendar

    def is_business_day(day: date) -> bool:
        return day.weekday() < 5 and day not in national_holidays and day not in local_holidays

    if is_business_day(unadjusted_due):
        return DeadlineCalculation(
            "CALCULADA",
            period_start,
            period_end,
            unadjusted_due,
            unadjusted_due,
            version,
        )

    candidate = unadjusted_due
    encountered_weekend = False
    encountered_national = False
    encountered_local = False
    while candidate.month == unadjusted_due.month and not is_business_day(candidate):
        encountered_weekend = encountered_weekend or candidate.weekday() >= 5
        encountered_national = encountered_national or candidate in national_holidays
        encountered_local = encountered_local or candidate in local_holidays
        candidate += timedelta(days=1)
    if candidate.month != unadjusted_due.month:
        adjusted = _last_business_day(unadjusted_due, national_holidays, local_holidays)
        reason = "TRASLADO_ULTIMO_DIA_HABIL"
    else:
        adjusted = candidate
        reason = (
            "FIN_DE_SEMANA_Y_FERIADO_NACIONAL_Y_LOCAL"
            if encountered_weekend and encountered_national and encountered_local
            else "FIN_DE_SEMANA_Y_FERIADO_NACIONAL"
            if encountered_weekend and encountered_national
            else "FIN_DE_SEMANA_Y_FERIADO_LOCAL"
            if encountered_weekend and encountered_local
            else "FERIADO_NACIONAL_Y_LOCAL"
            if encountered_national and encountered_local
            else "FIN_DE_SEMANA"
            if encountered_weekend
            else "FERIADO_NACIONAL"
            if encountered_national
            else "FERIADO_LOCAL"
        )
    return DeadlineCalculation(
        "CALCULADA",
        period_start,
        period_end,
        unadjusted_due,
        adjusted,
        version,
        reason,
    )


__all__ = [
    "DeadlineCalculation",
    "compute_obligation_deadline",
    "expected_due_month",
    "fiscal_periods",
    "holiday_calendar_validation_error",
    "is_supported_date_formula",
    "normalize_holiday_location_key",
]
