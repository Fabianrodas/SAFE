"""Timezone-aware marketplace slots follow published service durations."""

from datetime import UTC, date, datetime, time

from app.modules.marketplace.availability import (
    AvailabilityWindow,
    BusyInterval,
    build_service_availability,
)


def test_slots_advance_by_service_duration_and_use_half_open_busy_intervals() -> None:
    slots = build_service_availability(
        timezone_name="America/Guayaquil",
        duration_minutes=60,
        service_modality="VIRTUAL",
        start_date=date(2027, 1, 4),
        days=1,
        now=datetime(2026, 10, 1, tzinfo=UTC),
        windows=[AvailabilityWindow(1, time(9), time(13), "VIRTUAL")],
        busy_intervals=[
            BusyInterval(
                datetime(2027, 1, 4, 15, tzinfo=UTC),
                datetime(2027, 1, 4, 16, tzinfo=UTC),
            ),
            BusyInterval(
                datetime(2027, 1, 4, 16, tzinfo=UTC),
                datetime(2027, 1, 4, 17, tzinfo=UTC),
                cancelada=True,
            ),
        ],
    )

    assert [(slot.hora_inicio, slot.hora_fin, slot.ocupado) for slot in slots] == [
        (time(9), time(10), False),
        (time(10), time(11), True),
        (time(11), time(12), False),
        (time(12), time(13), False),
    ]


def test_slots_match_service_modality_and_deduplicate_overlapping_windows() -> None:
    slots = build_service_availability(
        timezone_name="America/Guayaquil",
        duration_minutes=60,
        service_modality="VIRTUAL",
        start_date=date(2027, 1, 4),
        days=1,
        now=datetime(2026, 10, 1, tzinfo=UTC),
        windows=[
            AvailabilityWindow(1, time(9), time(11), "VIRTUAL"),
            AvailabilityWindow(1, time(10), time(12), None),
            AvailabilityWindow(1, time(9), time(12), "PRESENCIAL"),
        ],
        busy_intervals=[],
    )

    assert [(slot.hora_inicio, slot.hora_fin) for slot in slots] == [
        (time(9), time(10)),
        (time(10), time(11)),
        (time(11), time(12)),
    ]


def test_invalid_or_missing_service_duration_never_generates_slots() -> None:
    for duration in (None, 0, -30):
        assert (
            build_service_availability(
                timezone_name="America/Guayaquil",
                duration_minutes=duration,
                service_modality="VIRTUAL",
                start_date=date(2027, 1, 4),
                days=1,
                now=datetime(2026, 10, 1, tzinfo=UTC),
                windows=[AvailabilityWindow(1, time(9), time(13), "VIRTUAL")],
                busy_intervals=[],
            )
            == []
        )


def test_nonexistent_and_ambiguous_dst_slots_are_excluded() -> None:
    spring = build_service_availability(
        timezone_name="Europe/Berlin",
        duration_minutes=60,
        service_modality="VIRTUAL",
        start_date=date(2027, 3, 28),
        days=1,
        now=datetime(2026, 10, 1, tzinfo=UTC),
        windows=[AvailabilityWindow(7, time(1), time(5), "VIRTUAL")],
        busy_intervals=[],
    )
    autumn = build_service_availability(
        timezone_name="Europe/Berlin",
        duration_minutes=60,
        service_modality="VIRTUAL",
        start_date=date(2026, 10, 25),
        days=1,
        now=datetime(2026, 10, 1, tzinfo=UTC),
        windows=[AvailabilityWindow(7, time(1), time(5), "VIRTUAL")],
        busy_intervals=[],
    )

    assert [(slot.hora_inicio, slot.hora_fin) for slot in spring] == [
        (time(3), time(4)),
        (time(4), time(5)),
    ]
    assert [(slot.hora_inicio, slot.hora_fin) for slot in autumn] == [
        (time(3), time(4)),
        (time(4), time(5)),
    ]
