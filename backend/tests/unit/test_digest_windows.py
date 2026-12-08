from datetime import UTC, date, datetime

from app.modules.notifications.digests import _bounds


def test_digest_period_runs_from_ecuador_midnight_to_ecuador_midnight() -> None:
    bounds = _bounds({"desde": "2026-12-07", "hasta": "2026-12-08"})

    assert bounds["desde"].astimezone(UTC) == datetime(2026, 12, 7, 5, tzinfo=UTC)
    assert bounds["hasta"].astimezone(UTC) == datetime(2026, 12, 8, 5, tzinfo=UTC)
    assert bounds["hasta"].date() == date(2026, 12, 8)
