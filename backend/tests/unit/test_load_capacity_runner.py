"""Unit contracts for the local PROD-08 capacity runner."""

import pytest

from scripts.load_capacity import percentile, summarize_latencies


def test_percentile_uses_nearest_rank_for_load_samples() -> None:
    assert percentile(list(range(1, 101)), 95) == 95


def test_percentile_rejects_empty_samples_and_out_of_range_values() -> None:
    with pytest.raises(ValueError, match="at least one"):
        percentile([], 95)
    with pytest.raises(ValueError, match="between 0 and 100"):
        percentile([1.0], 101)


def test_summary_compares_p95_with_target_and_reports_errors() -> None:
    summary = summarize_latencies([100.0] * 94 + [3010.0] * 6, target_ms=3000)

    assert summary == {
        "count": 100,
        "p50_ms": 100.0,
        "p95_ms": 3010.0,
        "p99_ms": 3010.0,
        "target_ms": 3000,
        "within_target": False,
    }


def test_summary_rejects_non_positive_targets() -> None:
    with pytest.raises(ValueError, match="positive"):
        summarize_latencies([1.0], target_ms=0)
