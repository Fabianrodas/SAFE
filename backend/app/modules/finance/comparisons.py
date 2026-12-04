"""Historical financial comparison and sector benchmark selection."""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.modules.finance.indicators import get_persisted_indicators

_PERCENTILES = (10, 25, 50, 75, 90)
_RANK_QUANTUM = Decimal("0.001")


def _discontinuity_reason(previous: dict[str, Any], current: dict[str, Any]) -> str | None:
    if not previous["metadata_snapshot_completa"] or not current["metadata_snapshot_completa"]:
        return "No se guardó toda la definición histórica para una comparación segura."
    if (
        previous["formula"] != current["formula"]
        or previous["version_formula"] != current["version_formula"]
        or previous["magnitudes"] != current["magnitudes"]
    ):
        return "La fórmula cambió entre periodos; los resultados no usan la misma metodología."
    if previous["unidad"] != current["unidad"]:
        return "La unidad cambió entre periodos; los resultados no se pueden restar."
    if any(
        previous[key] != current[key]
        for key in ("umbral_bueno", "umbral_regular", "mejor_si_mayor")
    ):
        return (
            "Cambió la referencia del semáforo; no se muestra una variación entre reglas distintas."
        )
    return None


def estimate_percentile(value: Decimal, markers: list[Decimal]) -> tuple[Decimal | None, str]:
    """Interpolate a value within P10-P90; avoid extrapolating beyond samples."""
    if len(markers) != len(_PERCENTILES) or any(
        left > right for left, right in zip(markers, markers[1:], strict=False)
    ):
        raise ValueError("percentile markers must be ordered P10 through P90")
    if value < markers[0]:
        return None, "POR_DEBAJO_P10"
    if value > markers[-1]:
        return None, "POR_ENCIMA_P90"

    exact = [rank for rank, marker in zip(_PERCENTILES, markers, strict=True) if marker == value]
    if exact:
        rank = Decimal(max(exact))
        return rank.quantize(_RANK_QUANTUM), "DENTRO_P10_P90"

    for index in range(1, len(markers)):
        lower, upper = markers[index - 1], markers[index]
        if lower < value < upper:
            fraction = (value - lower) / (upper - lower)
            rank = Decimal(_PERCENTILES[index - 1]) + fraction * Decimal(
                _PERCENTILES[index] - _PERCENTILES[index - 1]
            )
            return rank.quantize(_RANK_QUANTUM, rounding=ROUND_HALF_UP), "DENTRO_P10_P90"
    raise ValueError("could not locate value among ordered percentile markers")


async def compare_indicator_records(
    session: AsyncSession, record_a_id: UUID, record_b_id: UUID
) -> dict[str, Any]:
    """Compare two authorized, confirmed records and contextualize B by benchmark."""
    records = (
        (
            await session.execute(
                text(
                    "SELECT registro_financiero_id,periodo,version,estado,cluster_id_snapshot,"
                    "tamano_empresa_snapshot::text AS tamano_empresa "
                    "FROM public.registro_financiero "
                    "WHERE registro_financiero_id IN (:record_a_id,:record_b_id)"
                ),
                {"record_a_id": record_a_id, "record_b_id": record_b_id},
            )
        )
        .mappings()
        .all()
    )
    by_id = {row["registro_financiero_id"]: row for row in records}
    record_a = by_id.get(record_a_id)
    record_b = by_id.get(record_b_id)
    if record_a is None or record_b is None:
        raise NotFoundError("FINANCIAL_RECORD_NOT_FOUND", "No encontramos el registro solicitado.")

    indicators_a = await get_persisted_indicators(session, record_a_id)
    indicators_b = await get_persisted_indicators(session, record_b_id)
    by_code_a = {str(item["codigo"]): item for item in indicators_a}
    benchmark_rows = (
        (
            await session.execute(
                text(
                    "SELECT DISTINCT ON (indicator.codigo) indicator.codigo,"
                    "benchmark.benchmark_id,benchmark.periodo_referencia,benchmark.fuente,"
                    "benchmark.percentil_10,benchmark.percentil_25,benchmark.percentil_50,"
                    "benchmark.percentil_75,benchmark.percentil_90,benchmark.cantidad_muestra "
                    "FROM public.benchmark_indicador benchmark "
                    "JOIN public.indicador indicator USING (indicador_id) "
                    "WHERE benchmark.activo AND indicator.activo "
                    "AND benchmark.fuente IS NOT NULL AND btrim(benchmark.fuente) <> '' "
                    "AND benchmark.cantidad_muestra > 0 "
                    "AND benchmark.cluster_id=:cluster_id "
                    "AND benchmark.banda_tamano=CAST(:size AS public.tamano_empresa_enum) "
                    "AND benchmark.periodo_referencia <= :period "
                    "AND COALESCE(benchmark.vigente_desde,benchmark.periodo_referencia) <= :period "
                    "AND (benchmark.vigente_hasta IS NULL OR benchmark.vigente_hasta >= :period) "
                    "ORDER BY indicator.codigo,benchmark.periodo_referencia DESC,"
                    "benchmark.created_at DESC"
                ),
                {
                    "cluster_id": record_b["cluster_id_snapshot"],
                    "size": record_b["tamano_empresa"],
                    "period": record_b["periodo"],
                },
            )
        )
        .mappings()
        .all()
    )
    benchmarks = {str(row["codigo"]): row for row in benchmark_rows}

    comparisons: list[dict[str, Any]] = []
    for current in indicators_b:
        code = str(current["codigo"])
        previous = by_code_a.get(code)
        if previous is None:
            continue
        discontinuity = _discontinuity_reason(previous, current)
        comparable = discontinuity is None
        value_a = Decimal(str(previous["valor"])) if previous["valor"] is not None else None
        value_b = Decimal(str(current["valor"])) if current["valor"] is not None else None
        difference = (
            value_b - value_a
            if comparable and value_a is not None and value_b is not None
            else None
        )
        percentage = (
            difference / abs(value_a)
            if difference is not None and value_a is not None and value_a != 0
            else None
        )
        benchmark_row = benchmarks.get(code) if comparable and value_b is not None else None
        benchmark: dict[str, Any] | None = None
        if benchmark_row is not None and value_b is not None:
            markers = [Decimal(str(benchmark_row[f"percentil_{rank}"])) for rank in _PERCENTILES]
            percentile, position = estimate_percentile(value_b, markers)
            benchmark = {
                "id": str(benchmark_row["benchmark_id"]),
                "periodo_referencia": benchmark_row["periodo_referencia"].isoformat(),
                "fuente": benchmark_row["fuente"],
                "cantidad_muestra": benchmark_row["cantidad_muestra"],
                "percentiles": [str(marker) for marker in markers],
                "percentil_estimado": str(percentile) if percentile is not None else None,
                "posicion": position,
            }
        comparisons.append(
            {
                "codigo": code,
                "factor": current["factor"],
                "nombre": current["nombre"],
                "unidad": current["unidad"],
                "mejor_si_mayor": current["mejor_si_mayor"],
                "a": {
                    "valor": str(value_a) if value_a is not None else None,
                    "semaforo": previous["semaforo"],
                    "estado_calculo": previous["estado_calculo"],
                    "unidad": previous["unidad"],
                    "version_formula": previous["version_formula"],
                    "formula": previous["formula"],
                    "umbral_bueno": previous["umbral_bueno"],
                    "umbral_regular": previous["umbral_regular"],
                    "mejor_si_mayor": previous["mejor_si_mayor"],
                    "fecha_corte": previous["fecha_corte"],
                },
                "b": {
                    "valor": str(value_b) if value_b is not None else None,
                    "semaforo": current["semaforo"],
                    "estado_calculo": current["estado_calculo"],
                    "unidad": current["unidad"],
                    "version_formula": current["version_formula"],
                    "formula": current["formula"],
                    "umbral_bueno": current["umbral_bueno"],
                    "umbral_regular": current["umbral_regular"],
                    "mejor_si_mayor": current["mejor_si_mayor"],
                    "fecha_corte": current["fecha_corte"],
                },
                "comparable": comparable,
                "motivo_no_comparable": discontinuity,
                "variacion": str(difference) if difference is not None else None,
                "variacion_porcentual": str(percentage) if percentage is not None else None,
                "benchmark": benchmark,
            }
        )
    return {
        "periodo_a": {
            "id": str(record_a["registro_financiero_id"]),
            "periodo": record_a["periodo"].isoformat(),
            "version": record_a["version"],
        },
        "periodo_b": {
            "id": str(record_b["registro_financiero_id"]),
            "periodo": record_b["periodo"].isoformat(),
            "version": record_b["version"],
        },
        "indicadores": comparisons,
    }
