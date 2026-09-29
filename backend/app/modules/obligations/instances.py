"""Persist idempotent company obligation instances from reviewed rules."""

import json
from calendar import monthrange
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, UnprocessableError
from app.modules.obligations.catalog import (
    _CATALOG_AND_RULES,
    _COMPANY_CONTEXT,
    _PARAMETERS,
    _rule_evaluation,
)
from app.modules.obligations.rules import effective_parameter, ninth_digit
from app.modules.obligations.schemas import (
    CompleteObligationRequest,
    CompleteObligationResponse,
    GenerateObligationsRequest,
    GenerateObligationsResponse,
)

_INSERT_GENERATED = text(
    "INSERT INTO public.obligacion_empresa (empresa_id,obligacion_id,regla_obligacion_id,"
    "periodo,fecha_limite) SELECT item.empresa_id,item.obligacion_id,item.regla_obligacion_id,"
    "item.periodo,item.fecha_limite FROM jsonb_to_recordset(CAST(:items AS jsonb)) AS item("
    "empresa_id uuid,obligacion_id uuid,regla_obligacion_id uuid,periodo date,fecha_limite date) "
    "ON CONFLICT ON CONSTRAINT uq_obligacion_empresa DO NOTHING RETURNING obligacion_empresa_id"
)

_LIST_INSTANCES = text(
    "SELECT instance.obligacion_empresa_id,obligation.codigo,obligation.nombre,"
    " obligation.categoria::text AS categoria,obligation.periodicidad::text AS periodicidad,"
    " instance.periodo,instance.fecha_limite,instance.base_calculo,instance.monto_estimado,"
    " instance.estado,instance.fecha_cumplimiento,instance.notas,instance.recordatorio_activo,"
    "instance.antelacion_dias"
    " FROM public.obligacion_empresa instance JOIN public.obligacion obligation"
    " USING (obligacion_id) WHERE instance.empresa_id=:company_id"
    " AND instance.periodo BETWEEN :period_start AND :period_end"
    " ORDER BY instance.fecha_limite,obligation.codigo,instance.periodo LIMIT 500"
)

_COMPLETE_INSTANCE = text(
    "UPDATE public.obligacion_empresa SET estado='CUMPLIDA',"
    " fecha_cumplimiento=COALESCE(fecha_cumplimiento,:completed_at),"
    " notas=COALESCE(:notes,notas),updated_at=:completed_at"
    " WHERE empresa_id=:company_id AND obligacion_empresa_id=:obligation_id"
    " RETURNING obligacion_empresa_id,estado,fecha_cumplimiento,notas"
)

_SUPPORTED_DATE_FORMULA = "FECHA_SEGUN_NOVENO_DIGITO(periodo, noveno_digito)"
_DAY_TABLE_CODE = "DIA_VENCIMIENTO_RUC"


async def _company(session: AsyncSession, user_id: UUID, company_id: UUID) -> dict[str, Any]:
    row = (
        (await session.execute(_COMPANY_CONTEXT, {"user_id": user_id, "company_id": company_id}))
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("OBLIGATION_COMPANY_NOT_FOUND", "No encontramos la empresa solicitada.")
    if row["role"] != "EMPRESA":
        raise NotFoundError("OBLIGATION_COMPANY_NOT_FOUND", "No encontramos la empresa solicitada.")
    return dict(row)


def _periods(request: GenerateObligationsRequest) -> list[date]:
    result: list[date] = []
    year, month = request.periodo_desde.year, request.periodo_desde.month
    while (year, month) <= (request.periodo_hasta.year, request.periodo_hasta.month):
        result.append(date(year, month, 1))
        if month == 12:
            year, month = year + 1, 1
        else:
            month += 1
    return result


def _next_month_due_date(period: date, digit: int, day_table: Any) -> date | None:
    if not isinstance(day_table, dict):
        return None
    raw_day = day_table.get(str(digit))
    if isinstance(raw_day, bool) or not isinstance(raw_day, int) or not 1 <= raw_day <= 31:
        return None
    year, month = (period.year + 1, 1) if period.month == 12 else (period.year, period.month + 1)
    if raw_day > monthrange(year, month)[1]:
        return None
    return date(year, month, raw_day)


async def generate_company_obligations(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    request: GenerateObligationsRequest,
) -> GenerateObligationsResponse:
    """Create only instances supported by a reviewed, effective rule and date table."""
    company = await _company(session, user_id, company_id)
    rows = [dict(row) for row in (await session.execute(_CATALOG_AND_RULES)).mappings()]
    parameter_rows = [dict(row) for row in (await session.execute(_PARAMETERS)).mappings()]
    grouped: dict[UUID, list[dict[str, Any]]] = {}
    for row in rows:
        grouped.setdefault(row["obligacion_id"], []).append(row)

    periods = _periods(request)
    planned: list[dict[str, str]] = []
    skipped: dict[tuple[str, str], None] = {}
    for obligation_rows in grouped.values():
        catalog = obligation_rows[0]
        rules = [row for row in obligation_rows if row["regla_obligacion_id"] is not None]
        if catalog["periodicidad"] != "MENSUAL":
            skipped[(catalog["codigo"], "UNSUPPORTED_PERIODICITY")] = None
            continue
        if not rules:
            skipped[(catalog["codigo"], "NO_RULE_CONFIGURED")] = None
            continue

        for period in periods:
            result = _rule_evaluation(rules, company, period, parameter_rows)
            if result["state"] != "APLICA":
                skipped[(catalog["codigo"], str(result["reason"] or result["state"]))] = None
                continue
            selected_rule = next(
                row for row in rules if str(row["regla_obligacion_id"]) == result["rule_id"]
            )
            if str(selected_rule["formula_fecha"] or "").strip() != _SUPPORTED_DATE_FORMULA:
                skipped[(catalog["codigo"], "DATE_FORMULA_UNSUPPORTED")] = None
                continue
            digit = ninth_digit(str(company["ruc"]))
            day_table = effective_parameter(parameter_rows, _DAY_TABLE_CODE, period)
            if day_table is None:
                skipped[(catalog["codigo"], "MISSING_NORMATIVE_PARAMETER")] = None
                continue
            due_date = _next_month_due_date(period, digit, day_table)
            if due_date is None:
                skipped[(catalog["codigo"], "INVALID_DUE_DAY_PARAMETER")] = None
                continue
            planned.append(
                {
                    "empresa_id": str(company_id),
                    "obligacion_id": str(catalog["obligacion_id"]),
                    "regla_obligacion_id": str(selected_rule["regla_obligacion_id"]),
                    "periodo": period.isoformat(),
                    "fecha_limite": due_date.isoformat(),
                }
            )

    created_count = 0
    if planned:
        inserted = await session.execute(
            _INSERT_GENERATED, {"items": json.dumps(planned, separators=(",", ":"))}
        )
        created_count = len(inserted.scalars().all())
    return GenerateObligationsResponse(
        created_count=created_count,
        existing_count=len(planned) - created_count,
        skipped=[{"codigo": code, "reason": reason} for code, reason in sorted(skipped)],
    )


async def list_company_obligations(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    period_start: date,
    period_end: date,
    as_of: date,
) -> dict[str, Any]:
    if period_start.day != 1 or period_end.day != 1:
        raise UnprocessableError(
            "OBLIGATION_PERIOD_INVALID", "Los periodos deben iniciar el primer día del mes."
        )
    months = (period_end.year - period_start.year) * 12 + period_end.month - period_start.month
    if months < 0 or months > 11:
        raise UnprocessableError(
            "OBLIGATION_PERIOD_RANGE_INVALID",
            "El rango debe abarcar entre uno y doce periodos mensuales.",
        )
    await _company(session, user_id, company_id)
    rows = (
        await session.execute(
            _LIST_INSTANCES,
            {
                "company_id": company_id,
                "period_start": period_start,
                "period_end": period_end,
            },
        )
    ).mappings()
    items: list[dict[str, Any]] = []
    for row in rows:
        item = dict(row)
        if item["fecha_cumplimiento"] is not None:
            item["estado"] = "CUMPLIDA"
        elif item["fecha_limite"] < as_of:
            item["estado"] = "VENCIDA"
        elif (item["fecha_limite"] - as_of).days <= 15:
            item["estado"] = "PROXIMA"
        else:
            item["estado"] = "PENDIENTE"
        item["id"] = str(item.pop("obligacion_empresa_id"))
        items.append(item)
    return {
        "empresa_id": str(company_id),
        "periodo_desde": period_start,
        "periodo_hasta": period_end,
        "items": items,
    }


async def complete_company_obligation(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    obligation_id: UUID,
    request: CompleteObligationRequest,
) -> CompleteObligationResponse:
    await _company(session, user_id, company_id)
    completed_at = datetime.now(UTC)
    row = (
        (
            await session.execute(
                _COMPLETE_INSTANCE,
                {
                    "company_id": company_id,
                    "obligation_id": obligation_id,
                    "completed_at": completed_at,
                    "notes": request.notas,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "OBLIGATION_INSTANCE_NOT_FOUND", "No encontramos la obligación solicitada."
        )
    return CompleteObligationResponse(
        id=row["obligacion_empresa_id"],
        estado="CUMPLIDA",
        fecha_cumplimiento=row["fecha_cumplimiento"],
        notas=row["notas"],
        verificacion_externa=False,
        mensaje="Marcada como cumplida por ti; esto no confirma recepción ni aceptación del SRI.",
    )
