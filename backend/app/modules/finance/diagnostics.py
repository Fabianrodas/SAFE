"""Read-only evidence snapshot for business diagnostics while scoring rules are open."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.finance.drafts import _company_context
from app.modules.finance.schemas import CompanyDiagnosticResponse

_LATEST_CONFIRMED_RECORD = text(
    "SELECT registro_financiero_id,periodo,version "
    "FROM public.registro_financiero WHERE empresa_id=:company_id AND estado='VIGENTE' "
    "ORDER BY periodo DESC,version DESC LIMIT 1"
)
_RECORD_EVIDENCE = text(
    "SELECT result.resultado_indicador_id,indicator.codigo,indicator.factor::text AS factor,"
    "indicator.nombre,indicator.unidad,result.valor,result.semaforo::text AS semaforo,"
    "result.version_formula,result.formula_snapshot "
    "FROM public.resultado_indicador result JOIN public.indicador indicator USING (indicador_id) "
    "WHERE result.registro_financiero_id=:record_id ORDER BY indicator.factor,indicator.codigo"
)
_DISCLAIMER = "Resumen informativo basado en datos disponibles; no sustituye asesoría profesional."


async def get_company_diagnostic(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> CompanyDiagnosticResponse:
    await _company_context(session, user_id, company_id)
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
    rows = (await session.execute(_RECORD_EVIDENCE, {"record_id": record_id})).mappings()
    for row in rows:
        value = row["valor"]
        semaforo = row["semaforo"]
        if value is not None:
            available += 1
        if semaforo == "VERDE":
            strengths.append(str(row["codigo"]))
        elif semaforo == "ROJO":
            risks.append(str(row["codigo"]))
        evidence.append(
            {
                "id": str(row["resultado_indicador_id"]),
                "codigo": str(row["codigo"]),
                "factor": str(row["factor"]),
                "nombre": str(row["nombre"]),
                "unidad": row["unidad"],
                "valor": str(value) if value is not None else None,
                "semaforo": str(semaforo) if semaforo is not None else None,
                "formula_version": str(row["version_formula"]),
                "formula": str(row["formula_snapshot"]),
            }
        )

    total = len(evidence)
    percentage = (
        (Decimal(available) * Decimal(100) / Decimal(total)).quantize(Decimal("0.01"))
        if total
        else None
    )
    return CompanyDiagnosticResponse(
        company_id=company_id,
        status="REGLAS_NO_VALIDADA",
        financial_record={
            "id": record_id,
            "periodo": record["periodo"],
            "version": record["version"],
        },
        score=None,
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
