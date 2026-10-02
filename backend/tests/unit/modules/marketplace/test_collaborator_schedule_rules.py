"""Recurring-window boundaries, modality compatibility and local time rules."""

import pytest
from pydantic import ValidationError

from app.core.errors import UnprocessableError
from app.modules.collaborators.availability import validate_availability
from app.modules.collaborators.schemas import CollaboratorScheduleRequest


def window(
    start: str, end: str, mode: str | None = "VIRTUAL", *, day: int = 1
) -> CollaboratorScheduleRequest:
    return CollaboratorScheduleRequest(
        dia_semana=day,
        hora_inicio=start,
        hora_fin=end,
        modalidad=mode,
    )


def test_adjacent_windows_are_half_open_and_modalities_may_change() -> None:
    validate_availability(
        timezone_name="America/Guayaquil",
        profile_modality="AMBAS",
        windows=[window("09:00", "10:00"), window("10:00", "11:00", "PRESENCIAL")],
    )


def test_any_overlap_on_the_same_day_is_rejected_across_modalities() -> None:
    with pytest.raises(UnprocessableError, match="solaparse") as error:
        validate_availability(
            timezone_name="America/Guayaquil",
            profile_modality="AMBAS",
            windows=[window("09:00", "10:00"), window("09:59", "11:00", "PRESENCIAL")],
        )
    assert error.value.code == "SCHEDULE_OVERLAP"


def test_overlap_on_another_day_is_allowed_and_legacy_null_mode_is_preserved() -> None:
    validate_availability(
        timezone_name="Europe/Berlin",
        profile_modality="VIRTUAL",
        windows=[window("09:00", "10:00", None)],
    )
    validate_availability(
        timezone_name="Europe/Berlin",
        profile_modality="VIRTUAL",
        windows=[window("09:00", "10:00"), window("09:00", "10:00", day=2)],
    )


def test_profile_modality_must_allow_every_explicit_window() -> None:
    with pytest.raises(UnprocessableError) as error:
        validate_availability(
            timezone_name="America/Guayaquil",
            profile_modality="VIRTUAL",
            windows=[window("09:00", "10:00", "PRESENCIAL")],
        )
    assert error.value.code == "SCHEDULE_MODALITY_INCOMPATIBLE"


@pytest.mark.parametrize("invalid", ["24:00", "09:60", "9:00", "09:00:00", "nope"])
def test_schedule_writes_require_strict_hhmm(invalid: str) -> None:
    with pytest.raises(ValidationError):
        window(invalid, "10:00")


def test_schedule_rejects_midnight_wrap_and_non_increasing_ranges() -> None:
    for start, end in [("23:00", "00:00"), ("10:00", "10:00"), ("11:00", "10:00")]:
        with pytest.raises(ValidationError):
            window(start, end)


def test_zone_must_be_a_real_iana_timezone() -> None:
    with pytest.raises(UnprocessableError) as error:
        validate_availability(
            timezone_name="Mars/Olympus",
            profile_modality="VIRTUAL",
            windows=[],
        )
    assert error.value.code == "TIMEZONE_INVALID"
