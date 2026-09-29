from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from app.modules.finance import dashboard


class _Mappings:
    def __init__(self, row: dict[str, object]) -> None:
        self._row = row

    def mappings(self) -> "_Mappings":
        return self

    def one_or_none(self) -> dict[str, object]:
        return self._row

    def one(self) -> dict[str, object]:
        return self._row


@pytest.mark.asyncio
async def test_dashboard_does_not_require_financial_cluster_for_company_access(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    company_id = uuid4()
    user_id = uuid4()
    session = AsyncMock()
    session.execute = AsyncMock(
        side_effect=[
            _Mappings({"role": "EMPRESA", "empresa_id": company_id}),
            _Mappings(
                {
                    "latest": None,
                    "previous": None,
                    "trend": [],
                    "indicators": [],
                    "obligations": {"outstanding_count": 0, "upcoming_count": 0, "items": []},
                }
            ),
        ]
    )
    monkeypatch.setattr(
        dashboard,
        "_company_context",
        AsyncMock(
            side_effect=AssertionError("Dashboard access must not require a financial cluster.")
        ),
        raising=False,
    )

    response = await dashboard.get_company_dashboard(session, user_id, company_id)

    assert response["company_id"] == str(company_id)
    assert response["financial"]["has_data"] is False
    assert session.execute.await_count == 2
