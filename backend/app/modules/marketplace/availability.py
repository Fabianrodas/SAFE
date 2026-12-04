"""Timezone-aware public availability derived from service lengths and schedule."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

SERVICE_MODALITIES = frozenset({"VIRTUAL", "PRESENCIAL"})
SCHEDULE_MODALITIES = frozenset({"VIRTUAL", "PRESENCIAL", "AMBAS"})
MAX_AVAILABILITY_DAYS = 30


async def lock_marketplace_date(
    session: AsyncSession, *, collaborator_id: UUID, booking_date: date
) -> None:
    """Serialize reservation, payment settlement and collaborator decisions by local date."""
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"marketplace-reservation:{collaborator_id}:{booking_date.isoformat()}"},
    )


@dataclass(frozen=True, slots=True)
class AvailabilityWindow:
    dia_semana: int
    hora_inicio: time
    hora_fin: time
    modalidad: str | None
    activo: bool = True


@dataclass(frozen=True, slots=True)
class BusyInterval:
    fecha_inicio: datetime
    fecha_fin: datetime
    cancelada: bool = False


@dataclass(frozen=True, slots=True)
class GeneratedSlot:
    fecha: date
    hora_inicio: time
    hora_fin: time
    ocupado: bool


def _localize_unambiguous(value: datetime, timezone: ZoneInfo) -> datetime | None:
    """Return one valid local instant; skip nonexistent and repeated wall times."""
    valid: dict[timedelta | None, datetime] = {}
    for fold in (0, 1):
        candidate = value.replace(tzinfo=timezone, fold=fold)
        round_trip = candidate.astimezone(UTC).astimezone(timezone).replace(tzinfo=None)
        if round_trip == value:
            valid[candidate.utcoffset()] = candidate
    if len(valid) != 1:
        return None
    return next(iter(valid.values()))


def build_service_availability(
    *,
    timezone_name: str,
    duration_minutes: int | None,
    service_modality: str,
    start_date: date,
    days: int,
    now: datetime,
    windows: list[AvailabilityWindow],
    busy_intervals: list[BusyInterval],
) -> list[GeneratedSlot]:
    """Derive bookable windows, starting each service-length slot at its schedule anchor.

    Schedule and appointment ranges are half-open: an appointment ending when a slot
    starts does not occupy that slot. The caller bounds the range to 30 days and
    supplies only persisted, non-cancelled appointments when possible.
    """
    if days < 1 or days > MAX_AVAILABILITY_DAYS:
        raise ValueError("availability day range is outside its allowed bounds")
    if duration_minutes is None or duration_minutes <= 0:
        return []
    if service_modality not in SERVICE_MODALITIES:
        return []
    if now.tzinfo is None:
        raise ValueError("now must include a timezone")

    timezone = ZoneInfo(timezone_name)
    now_utc = now.astimezone(UTC)
    busy_utc = [
        (interval.fecha_inicio.astimezone(UTC), interval.fecha_fin.astimezone(UTC))
        for interval in busy_intervals
        if not interval.cancelada
        and interval.fecha_inicio.tzinfo is not None
        and interval.fecha_fin.tzinfo is not None
        and interval.fecha_fin > interval.fecha_inicio
    ]
    slots: dict[tuple[date, time, time], bool] = {}

    for offset in range(days):
        service_date = start_date + timedelta(days=offset)
        weekday = service_date.isoweekday()
        for window in windows:
            if (
                not window.activo
                or window.dia_semana != weekday
                or window.modalidad not in (None, "AMBAS", service_modality)
                or window.modalidad not in (None, *SCHEDULE_MODALITIES)
                or window.hora_inicio >= window.hora_fin
                or window.hora_inicio.second
                or window.hora_inicio.microsecond
                or window.hora_fin.second
                or window.hora_fin.microsecond
            ):
                continue

            schedule_start = window.hora_inicio.hour * 60 + window.hora_inicio.minute
            schedule_end = window.hora_fin.hour * 60 + window.hora_fin.minute
            for start_minute in range(
                schedule_start,
                schedule_end - duration_minutes + 1,
                duration_minutes,
            ):
                end_minute = start_minute + duration_minutes
                start_wall = datetime.combine(service_date, time.min) + timedelta(
                    minutes=start_minute
                )
                end_wall = datetime.combine(service_date, time.min) + timedelta(minutes=end_minute)
                start_local = _localize_unambiguous(start_wall, timezone)
                end_local = _localize_unambiguous(end_wall, timezone)
                if start_local is None or end_local is None:
                    continue

                start_utc = start_local.astimezone(UTC)
                end_utc = end_local.astimezone(UTC)
                if (
                    end_utc <= start_utc
                    or end_utc - start_utc != timedelta(minutes=duration_minutes)
                    or start_utc <= now_utc
                ):
                    continue

                start_time = time(start_minute // 60, start_minute % 60)
                end_time = time(end_minute // 60, end_minute % 60)
                key = (service_date, start_time, end_time)
                occupied = any(
                    start_utc < busy_end and end_utc > busy_start
                    for busy_start, busy_end in busy_utc
                )
                slots[key] = slots.get(key, False) or occupied

    return [
        GeneratedSlot(fecha=fecha, hora_inicio=hora_inicio, hora_fin=hora_fin, ocupado=ocupado)
        for (fecha, hora_inicio, hora_fin), ocupado in sorted(slots.items())
    ]
