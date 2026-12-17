"""Calendar boundaries and empty aggregates for collaborator dashboard metrics."""

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

import pytest

from app.modules.collaborators.dashboard import _make_metrics, _periodos

ZONA = ZoneInfo("America/Guayaquil")


@pytest.mark.parametrize(
    ("as_of", "desde", "hasta", "anterior_hasta"),
    [
        (
            datetime(2027, 1, 1, 4, 30, tzinfo=UTC),
            date(2026, 12, 1),
            date(2026, 12, 31),
            date(2025, 12, 31),
        ),
        (
            datetime(2024, 3, 1, 4, 59, tzinfo=UTC),
            date(2024, 2, 1),
            date(2024, 2, 29),
            date(2023, 2, 28),
        ),
    ],
)
def test_windows_follow_collaborator_local_day(
    as_of: datetime, desde: date, hasta: date, anterior_hasta: date
) -> None:
    periodos = _periodos("MES", as_of, ZONA)

    assert (periodos.desde, periodos.hasta) == (desde, hasta)
    assert periodos.anterior_hasta == anterior_hasta
    limites = periodos.parametros()
    assert limites["current_end"] == limites["next_start"]


def test_metrics_keep_empty_state_and_null_variation_when_previous_is_zero() -> None:
    respuestas = [
        {
            "lado": "ACTUAL",
            "mes": "2026-10",
            "semana": 4,
            "respondidas": 2,
            "horas_respuesta": 3,
            "aceptadas": 1,
        }
    ]
    by_key = {m.clave: m for m in _make_metrics([], respuestas, "MES", comparable=True)}

    assert by_key["SERVICIOS"].total_actual == 0
    assert by_key["SERVICIOS"].total_anterior == 0
    assert by_key["SERVICIOS"].variacion is None
    assert by_key["SERVICIOS"].serie == []
    assert by_key["TIEMPO_RESPUESTA"].total_actual == 1.5
    assert by_key["TIEMPO_RESPUESTA"].serie[0].semana == 4
    assert by_key["TASA_ACEPTACION"].total_actual == 50


def test_long_view_weights_rates_by_requests_and_groups_by_month() -> None:
    respuestas = [
        {"lado": "ACTUAL", "mes": mes, "semana": 1, "respondidas": n, "aceptadas": a}
        for mes, n, a in (("2026-09", 9, 9), ("2026-10", 1, 0))
    ]
    tasa = _make_metrics([], respuestas, "MAT", comparable=False)[3]

    assert tasa.total_actual == 90
    assert tasa.total_anterior is None
    assert [(p.mes, p.valor) for p in tasa.serie] == [("2026-09", 100), ("2026-10", 0)]
