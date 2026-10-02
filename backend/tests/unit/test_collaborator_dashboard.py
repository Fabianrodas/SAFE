"""Calendar boundaries and empty aggregates for collaborator dashboard metrics."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest

from app.modules.collaborators.dashboard import _make_metrics, _period_bounds


@pytest.mark.parametrize(
    ("as_of", "current", "previous"),
    [
        (datetime(2027, 1, 1, 4, 30, tzinfo=UTC), "2026-12", "2026-11"),
        (datetime(2024, 3, 1, 4, 59, tzinfo=UTC), "2024-02", "2024-01"),
    ],
)
def test_period_bounds_follow_collaborator_local_month(
    as_of: datetime, current: str, previous: str
) -> None:
    zone = ZoneInfo("America/Guayaquil")
    previous_start, current_start, next_start, current_label, previous_label = _period_bounds(
        as_of, zone
    )

    assert current_label == current
    assert previous_label == previous
    assert previous_start.astimezone(UTC) < current_start.astimezone(UTC)
    assert next_start.astimezone(UTC) > current_start.astimezone(UTC)
    assert current_start.astimezone(zone).day == 1
    assert next_start.astimezone(zone).day == 1


def test_dashboard_metrics_keep_empty_state_and_null_variation_when_previous_is_zero() -> None:
    metrics = _make_metrics(
        {
            "citas_por_semana": [],
            "respuestas_por_semana": [
                {
                    "periodo": "2026-10",
                    "semana": 4,
                    "respondidas": 2,
                    "horas_respuesta": 3,
                    "aceptadas": 1,
                }
            ],
        },
        current_period="2026-10",
        previous_period="2026-09",
    )
    by_key = {metric.clave: metric for metric in metrics}

    assert by_key["SERVICIOS"].total_este_mes == 0
    assert by_key["SERVICIOS"].total_mes_anterior == 0
    assert by_key["SERVICIOS"].variacion is None
    assert by_key["TIEMPO_RESPUESTA"].total_este_mes == 1.5
    assert by_key["TIEMPO_RESPUESTA"].serie[0].semana == 4
    assert by_key["TASA_ACEPTACION"].total_este_mes == 50
    assert by_key["TASA_ACEPTACION"].variacion is None
