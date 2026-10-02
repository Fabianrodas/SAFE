"""Domain rules for a collaborator's recurring local availability."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.core.errors import UnprocessableError
from app.modules.collaborators.schemas import CollaboratorScheduleRequest


@dataclass(frozen=True, slots=True)
class ScheduleWindow:
    id: object
    dia_semana: int
    hora_inicio: time
    hora_fin: time
    modalidad: str | None


type AvailabilityWindow = CollaboratorScheduleRequest | ScheduleWindow


def _wall_time(value: str | time) -> str:
    if isinstance(value, time):
        return value.strftime("%H:%M:%S")
    rendered = value
    return f"{rendered}:00" if len(rendered) == 5 else rendered[:8]


def schedule_signature(windows: Sequence[AvailabilityWindow]) -> tuple[tuple[object, ...], ...]:
    """Order-independent signature without row IDs for safe replay detection."""
    return tuple(
        sorted(
            (
                window.dia_semana,
                _wall_time(window.hora_inicio),
                _wall_time(window.hora_fin),
                window.modalidad or "",
            )
            for window in windows
        )
    )


def validate_availability(
    *,
    timezone_name: str,
    profile_modality: str,
    windows: Sequence[AvailabilityWindow],
) -> None:
    try:
        ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise UnprocessableError(
            "TIMEZONE_INVALID", "Selecciona una zona horaria IANA válida."
        ) from error

    compatible = {
        "VIRTUAL": {"VIRTUAL"},
        "PRESENCIAL": {"PRESENCIAL"},
        "AMBAS": {"VIRTUAL", "PRESENCIAL", "AMBAS"},
    }.get(profile_modality)
    if compatible is None:
        raise UnprocessableError("MODALITY_INVALID", "La modalidad de atención no es válida.")

    by_day: dict[int, list[AvailabilityWindow]] = {}
    for window in windows:
        if window.modalidad is not None and window.modalidad not in compatible:
            raise UnprocessableError(
                "SCHEDULE_MODALITY_INCOMPATIBLE",
                "Cada horario debe ser compatible con la modalidad general del perfil.",
            )
        by_day.setdefault(window.dia_semana, []).append(window)

    for day_windows in by_day.values():
        ordered = sorted(day_windows, key=lambda item: _wall_time(item.hora_inicio))
        for previous, current in zip(ordered, ordered[1:], strict=False):
            if _wall_time(current.hora_inicio) < _wall_time(previous.hora_fin):
                raise UnprocessableError(
                    "SCHEDULE_OVERLAP", "Los bloques de un mismo día no pueden solaparse."
                )
