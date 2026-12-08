import pytest

from app.modules.marketplace import lifecycle


class _Session:
    def __init__(self) -> None:
        self.outcome: str | None = None

    async def __aenter__(self) -> "_Session":
        return self

    async def __aexit__(self, *_exc: object) -> None:
        return None

    async def commit(self) -> None:
        self.outcome = "commit"

    async def rollback(self) -> None:
        self.outcome = "rollback"


@pytest.mark.asyncio
@pytest.mark.parametrize(("expired", "reminded", "outcome"), [(1, 0, "commit"), (0, 0, "rollback")])
async def test_maintenance_commits_only_when_something_changed(
    monkeypatch: pytest.MonkeyPatch, expired: int, reminded: int, outcome: str
) -> None:
    session = _Session()

    async def fake_expire(_session: object, *, environment: str) -> int:
        assert environment == "local"
        return expired

    async def fake_remind(_session: object, _now: object) -> int:
        return reminded

    monkeypatch.setattr(lifecycle, "expire_overdue_marketplace_requests", fake_expire)
    monkeypatch.setattr(lifecycle, "send_due_appointment_reminders", fake_remind)

    await lifecycle.run_marketplace_maintenance(lambda: session, "local")  # type: ignore[arg-type]

    assert session.outcome == outcome
