"""Company diagnostic: evidence plus the health score, computed only here.

Score = Σ(peso × puntos) / Σ peso over indicators with a value and a weight.
Weights live in ``indicador.peso_salud_financiera`` (admin catalog); the yellow
points and the approval switch live in ``metodologia_salud``. While the latest
methodology version is not validated the response carries no score at all.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.finance.drafts import _company_context
from app.modules.finance.schemas import CompanyDiagnosticResponse

_LATEST_CONFIRMED_RECORD = text(
    "SELECT registro_financiero_id,periodo,version "
    "FROM public.registro_financiero WHERE empresa_id=:company_id AND estado='VIGENTE' "
    "AND cierre_completo "
    "AND periodo < date_trunc('month',CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date "
    "ORDER BY periodo DESC,version DESC LIMIT 1"
)
_RECORD_EVIDENCE = text(
    "SELECT result.resultado_indicador_id,indicator.codigo,indicator.factor::text AS factor,"
    "indicator.nombre,indicator.unidad,result.valor,result.semaforo::text AS semaforo,"
    "result.estado_calculo,"
    "result.version_formula,result.formula_snapshot,indicator.peso_salud_financiera "
    "FROM public.resultado_indicador result JOIN public.indicador indicator USING (indicador_id) "
    "WHERE result.registro_financiero_id=:record_id ORDER BY indicator.factor,indicator.codigo"
)
_CURRENT_METHODOLOGY = text(
    "SELECT version,validada,puntos_amarillo,aprobado_en "
    "FROM public.metodologia_salud ORDER BY version DESC LIMIT 1"
)
_DISCLAIMER = "Resumen informativo basado en datos disponibles; no sustituye asesoría profesional."
_CENT = Decimal("0.01")
_COLORS = ("VERDE", "AMARILLO", "ROJO")

type ScoreLabel = Literal["Saludable", "Estable", "En riesgo", "Crítico"]
type ScoringItem = tuple[str, str | None, Decimal | None]


@dataclass(frozen=True)
class HealthMethodology:
    version: int
    validated: bool
    yellow_points: Decimal
    approved_at: datetime | None


async def load_health_methodology(session: AsyncSession) -> HealthMethodology:
    row = (await session.execute(_CURRENT_METHODOLOGY)).mappings().one_or_none()
    if row is None:  # sin versiones: se comporta como no validada
        return HealthMethodology(0, False, Decimal(55), None)
    return HealthMethodology(
        int(row["version"]),
        bool(row["validada"]),
        Decimal(row["puntos_amarillo"]),
        row["aprobado_en"],
    )


def score_label(score: Decimal) -> ScoreLabel:
    if score >= 80:
        return "Saludable"
    if score >= 60:
        return "Estable"
    if score >= 40:
        return "En riesgo"
    return "Crítico"


def weighted_score(
    items: list[ScoringItem], yellow_points: Decimal
) -> tuple[Decimal | None, list[dict[str, object]]]:
    """``items`` = (factor, semáforo, peso). Returns (score, per-factor breakdown)."""
    points = {"VERDE": Decimal(100), "AMARILLO": yellow_points, "ROJO": Decimal(0)}
    weighted: dict[str, Decimal] = defaultdict(Decimal)
    weights: dict[str, Decimal] = defaultdict(Decimal)
    for factor, semaforo, weight in items:
        if semaforo not in points or weight is None or weight <= 0:
            continue
        weighted[factor] += weight * points[semaforo]
        weights[factor] += weight
    total_weight = sum(weights.values(), Decimal(0))
    if total_weight == 0:
        return None, []
    factors: list[dict[str, object]] = [
        {
            "factor": factor,
            "score": (weighted[factor] / weights[factor]).quantize(_CENT, ROUND_HALF_UP),
            "weight": (weights[factor] / total_weight).quantize(Decimal("0.0001"), ROUND_HALF_UP),
        }
        for factor in sorted(weights)
    ]
    score = (sum(weighted.values(), Decimal(0)) / total_weight).quantize(_CENT, ROUND_HALF_UP)
    return score, factors


async def get_company_diagnostic(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> CompanyDiagnosticResponse:
    await _company_context(session, user_id, company_id)
    methodology = await load_health_methodology(session)
    methodology_payload = {
        "version": methodology.version,
        "validated": methodology.validated,
        "approved_at": methodology.approved_at,
    }
    counts = {
        "verde": 0,
        "amarillo": 0,
        "rojo": 0,
        "no_disponible": 0,
        "no_interpretable": 0,
    }
    record = (
        (await session.execute(_LATEST_CONFIRMED_RECORD, {"company_id": company_id}))
        .mappings()
        .one_or_none()
    )
    if record is None:
        return CompanyDiagnosticResponse(
            company_id=company_id,
            status="NO_FINANCIAL_DATA",
            financial_record=None,
            score=None,
            score_label=None,
            factors=[],
            semaphore_counts=counts,
            methodology=methodology_payload,
            coverage={"available_indicators": 0, "total_indicators": 0, "percentage": None},
            strengths=[],
            risks=[],
            recommendations=[],
            professional_review_required=None,
            professional_review_status="NOT_CONFIGURED",
            evidence=[],
            disclaimer=_DISCLAIMER,
        )

    record_id = record["registro_financiero_id"]
    evidence: list[dict[str, object]] = []
    available = 0
    strengths: list[str] = []
    risks: list[str] = []
    scoring_items: list[ScoringItem] = []
    rows = (await session.execute(_RECORD_EVIDENCE, {"record_id": record_id})).mappings()
    for row in rows:
        value = row["valor"]
        semaforo = row["semaforo"]
        color = semaforo if value is not None and semaforo in _COLORS else None
        if value is not None:
            available += 1
        if color == "VERDE":
            strengths.append(str(row["codigo"]))
        elif color == "ROJO":
            risks.append(str(row["codigo"]))
        count_key = (
            "no_interpretable"
            if row["estado_calculo"] == "NO_INTERPRETABLE"
            else color.lower()
            if color
            else "no_disponible"
        )
        counts[count_key] += 1
        scoring_items.append((str(row["factor"]), color, row["peso_salud_financiera"]))
        evidence.append(
            {
                "id": str(row["resultado_indicador_id"]),
                "codigo": str(row["codigo"]),
                "factor": str(row["factor"]),
                "nombre": str(row["nombre"]),
                "unidad": row["unidad"],
                "valor": str(value) if value is not None else None,
                "semaforo": str(semaforo) if semaforo is not None else None,
                "estado_calculo": str(row["estado_calculo"]),
                "formula_version": str(row["version_formula"]),
                "formula": str(row["formula_snapshot"]),
            }
        )

    score, factors = (
        weighted_score(scoring_items, methodology.yellow_points)
        if methodology.validated
        else (None, [])
    )
    total = len(evidence)
    percentage = (
        (Decimal(available) * Decimal(100) / Decimal(total)).quantize(_CENT) if total else None
    )
    return CompanyDiagnosticResponse(
        company_id=company_id,
        status="CALCULADO" if score is not None else "REGLAS_NO_VALIDADA",
        financial_record={
            "id": record_id,
            "periodo": record["periodo"],
            "version": record["version"],
        },
        score=score,
        score_label=score_label(score) if score is not None else None,
        factors=factors,
        semaphore_counts=counts,
        methodology=methodology_payload,
        coverage={
            "available_indicators": available,
            "total_indicators": total,
            "percentage": percentage,
        },
        strengths=strengths,
        risks=risks,
        recommendations=[],
        professional_review_required=None,
        professional_review_status="NOT_CONFIGURED",
        evidence=evidence,
        disclaimer=_DISCLAIMER,
    )
