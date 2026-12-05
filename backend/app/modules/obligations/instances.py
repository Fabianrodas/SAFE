"""Persist idempotent company obligation instances from reviewed rules."""

import json
from calendar import monthrange
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, UnprocessableError
from app.modules.finance.drafts import FIXED_COLUMNS
from app.modules.obligations.amounts import calculate_obligation_amount
from app.modules.obligations.calendar import (
    compute_obligation_deadline,
    expected_due_month,
    fiscal_periods,
)
from app.modules.obligations.catalog import (
    _CATALOG_AND_RULES,
    _COMPANY_CONTEXT,
    _PARAMETERS,
    _rule_evaluation,
)
from app.modules.obligations.rules import (
    Applicability,
    effective_parameter,
    effective_parameter_row,
    evaluate_rule,
    ninth_digit,
    referenced_parameter_codes,
)
from app.modules.obligations.schemas import (
    CompleteObligationRequest,
    CompleteObligationResponse,
    GenerateObligationsRequest,
    GenerateObligationsResponse,
)

_INSERT_GENERATED = text(
    "INSERT INTO public.obligacion_empresa AS existing "
    "(empresa_id,obligacion_id,regla_obligacion_id,"
    "periodo,periodo_hasta,periodicidad_aplicada,fecha_limite,fecha_calculada,motivo_ajuste,"
    "parametro_feriados_id,estado_calculo,base_calculo,monto_estimado,estado_monto,traza_monto) "
    "SELECT item.empresa_id,item.obligacion_id,"
    "item.regla_obligacion_id,item.periodo,item.periodo_hasta,item.periodicidad_aplicada,"
    "item.fecha_limite,item.fecha_calculada,item.motivo_ajuste,item.parametro_feriados_id,"
    "'CALCULADA',item.base_calculo,item.monto_estimado,item.estado_monto,item.traza_monto "
    "FROM jsonb_to_recordset(CAST(:items AS jsonb)) AS item("
    "empresa_id uuid,obligacion_id uuid,regla_obligacion_id uuid,periodo date,periodo_hasta date,"
    "periodicidad_aplicada varchar(20),fecha_limite date,fecha_calculada date,"
    "motivo_ajuste varchar(100),parametro_feriados_id uuid,base_calculo numeric(18,2),"
    "monto_estimado numeric(18,2),estado_monto varchar(32),traza_monto jsonb) "
    "ON CONFLICT (empresa_id,obligacion_id,periodo,periodicidad_aplicada) "
    "WHERE retirada_perfil_en IS NULL DO UPDATE SET "
    "periodo_hasta=EXCLUDED.periodo_hasta,fecha_limite=EXCLUDED.fecha_limite,"
    "fecha_calculada=EXCLUDED.fecha_calculada,motivo_ajuste=EXCLUDED.motivo_ajuste,"
    "parametro_feriados_id=EXCLUDED.parametro_feriados_id,estado_calculo='CALCULADA',"
    "base_calculo=EXCLUDED.base_calculo,monto_estimado=EXCLUDED.monto_estimado,"
    "estado_monto=EXCLUDED.estado_monto,traza_monto=EXCLUDED.traza_monto "
    "WHERE existing.estado<>'CUMPLIDA' AND existing.estado NOT IN ('NO_APLICA') "
    "AND existing.regla_obligacion_id IS NOT DISTINCT FROM EXCLUDED.regla_obligacion_id "
    "AND (existing.estado_calculo='LEGACY_SIN_VERSION' "
    "OR existing.base_calculo IS DISTINCT FROM EXCLUDED.base_calculo "
    "OR existing.monto_estimado IS DISTINCT FROM EXCLUDED.monto_estimado "
    "OR existing.estado_monto IS DISTINCT FROM EXCLUDED.estado_monto "
    "OR existing.traza_monto IS DISTINCT FROM EXCLUDED.traza_monto) "
    "RETURNING obligacion_empresa_id,(xmax=0) AS nueva"
)

_INSTANCE_SELECT = (
    "SELECT instance.obligacion_empresa_id,obligation.codigo,obligation.nombre,"
    " obligation.categoria::text AS categoria,"
    " instance.periodo,instance.periodo_hasta,"
    " instance.periodicidad_aplicada AS periodicidad,instance.fecha_limite,"
    " instance.fecha_calculada,instance.motivo_ajuste,instance.estado_calculo,"
    " holiday_parameter.valor->>'version' AS version_feriados,"
    " instance.base_calculo,instance.monto_estimado,instance.estado_monto,instance.traza_monto,"
    " instance.estado,instance.fecha_cumplimiento,instance.notas,instance.recordatorio_activo,"
    "instance.retirada_perfil_en,instance.motivo_retiro,"
    "instance.antelacion_dias"
    " FROM public.obligacion_empresa instance JOIN public.obligacion obligation"
    " USING (obligacion_id) LEFT JOIN public.parametro_normativo holiday_parameter"
    " ON holiday_parameter.parametro_normativo_id=instance.parametro_feriados_id"
)
_LIST_INSTANCES = text(
    _INSTANCE_SELECT
    + " WHERE instance.empresa_id=:company_id"
    + " AND instance.fecha_limite BETWEEN :due_start AND :due_end"
    + " ORDER BY instance.fecha_limite,obligation.codigo,instance.periodo LIMIT 500"
)
_GET_INSTANCE = text(
    _INSTANCE_SELECT
    + " WHERE instance.empresa_id=:company_id"
    + " AND instance.obligacion_empresa_id=:obligation_id"
)

_PROFILE_RECONCILIATION_CANDIDATES = text(
    "SELECT obligacion_empresa_id,obligacion_id,regla_obligacion_id,periodo,periodo_hasta,"
    "periodicidad_aplicada FROM public.obligacion_empresa WHERE empresa_id=:company_id "
    "AND retirada_perfil_en IS NULL AND estado IN ('PENDIENTE','PROXIMA','VENCIDA') "
    "AND periodo_hasta>=:effective_on FOR UPDATE"
)
_RETIRE_PROFILE_OBLIGATION = text(
    "UPDATE public.obligacion_empresa SET estado='NO_APLICA',recordatorio_activo=false,"
    "recordatorio_at=NULL,retirada_perfil_en=:effective_on,motivo_retiro=:reason,"
    "updated_at=clock_timestamp() WHERE empresa_id=:company_id "
    "AND obligacion_empresa_id=:instance_id AND retirada_perfil_en IS NULL "
    "AND estado IN ('PENDIENTE','PROXIMA','VENCIDA') "
    "RETURNING obligacion_empresa_id"
)
_INSERT_PROFILE_RECONCILIATION = text(
    "INSERT INTO public.obligacion_empresa_revision "
    "(empresa_id,obligacion_empresa_id,usuario_id,regla_obligacion_id,efectiva_desde,motivo,"
    "perfil_snapshot) VALUES (:company_id,:instance_id,:user_id,:rule_id,:effective_on,:reason,"
    "CAST(:profile_snapshot AS jsonb))"
)

_COMPLETE_INSTANCE = text(
    "UPDATE public.obligacion_empresa SET estado='CUMPLIDA',"
    "recordatorio_activo=false,recordatorio_at=NULL,"
    " fecha_cumplimiento=COALESCE(fecha_cumplimiento,:completed_at),"
    " notas=COALESCE(:notes,notas),updated_at=:completed_at"
    " WHERE empresa_id=:company_id AND obligacion_empresa_id=:obligation_id "
    "AND retirada_perfil_en IS NULL AND estado<>'NO_APLICA'"
    " RETURNING obligacion_empresa_id,estado,fecha_cumplimiento,notas"
)

_DAY_TABLE_CODE = "DIA_VENCIMIENTO_RUC"
_HOLIDAY_CALENDAR_CODE = "CALENDARIO_FERIADOS_EC"

_AMOUNT_CONCEPTS = text(
    "SELECT codigo,nombre,bloque::text AS bloque,tipo_dato::text AS tipo_dato,unidad "
    "FROM public.concepto_financiero WHERE activo"
)
_AMOUNT_RECORD_VALUE_COLUMNS = ",".join(
    f'record.{column} AS "{code}"' for code, column in FIXED_COLUMNS.items()
)
_AMOUNT_RECORDS = text(
    "SELECT record.registro_financiero_id,record.periodo,record.version,"
    "record.conceptos_ingresados," + _AMOUNT_RECORD_VALUE_COLUMNS + " "
    "FROM public.registro_financiero record WHERE record.empresa_id=:company_id "
    "AND record.periodo BETWEEN :period_start AND :period_end "
    "AND record.estado='VIGENTE' AND record.cierre_completo "
    "ORDER BY record.periodo,record.version"
)
_AMOUNT_EXTRA_VALUES = text(
    "SELECT record.periodo,record.version,concept.codigo,financial_value.valor_numerico,"
    "financial_value.validado FROM public.registro_financiero record "
    "JOIN public.valor_financiero financial_value USING (registro_financiero_id) "
    "JOIN public.concepto_financiero concept USING (concepto_financiero_id) "
    "WHERE record.empresa_id=:company_id AND record.periodo BETWEEN :period_start AND :period_end "
    "AND record.estado='VIGENTE' AND record.cierre_completo"
)


def _month_after(value: date, months: int) -> date:
    index = value.year * 12 + value.month - 1 + months
    return date(index // 12, index % 12 + 1, 1)


async def _load_amount_inputs(
    session: AsyncSession, company_id: UUID, period_start: date, period_end: date
) -> tuple[dict[str, dict[str, Any]], dict[date, dict[str, Any]]]:
    concept_rows = (await session.execute(_AMOUNT_CONCEPTS)).mappings()
    concepts = {str(row["codigo"]): dict(row) for row in concept_rows}
    bindings = {
        "company_id": company_id,
        "period_start": period_start,
        "period_end": period_end,
    }
    record_rows = (await session.execute(_AMOUNT_RECORDS, bindings)).mappings()
    records: dict[date, dict[str, Any]] = {}
    for row in record_rows:
        record: dict[str, Any] = {
            "version": int(row["version"] or 1),
            "values": {},
            "unverified": set(),
        }
        entered = set(row["conceptos_ingresados"] or ())
        for code, _column in FIXED_COLUMNS.items():
            value = row[code]
            if code in entered and value is not None:
                record["values"][code] = Decimal(str(value))
        records[row["periodo"]] = record

    extra_rows = (await session.execute(_AMOUNT_EXTRA_VALUES, bindings)).mappings()
    for row in extra_rows:
        financial_record = records.get(row["periodo"])
        if financial_record is None:
            continue
        code = str(row["codigo"])
        value = row["valor_numerico"]
        if row["validado"] is not True or value is None:
            financial_record["unverified"].add(code)
        else:
            financial_record["values"][code] = Decimal(str(value))
    return concepts, records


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


def _periodicity_for_company(catalog: dict[str, Any], company: dict[str, Any]) -> str:
    code = str(catalog["codigo"])
    taxpayer = str(company.get("tipo_contribuyente_codigo") or "")
    if code == "IVA_MENSUAL":
        return str(company.get("periodicidad_iva") or "NO_APLICA")
    if code == "RET_FUENTE_MENSUAL" and taxpayer in {
        "RIMPE_EMPRENDEDOR",
        "RIMPE_EMPRENDEDOR_SOCIEDAD",
    }:
        return "SEMESTRAL" if company.get("agente_retencion") is True else "NO_APLICA"
    return str(catalog["periodicidad"])


def _calendar_deadline_scope_supported(company: dict[str, Any]) -> bool:
    """Avoid applying ninth-digit rules to profiles with a different legal calendar."""
    return not (
        company.get("contribuyente_especial") is True or company.get("gran_contribuyente") is True
    )


def _calendar_deadline_scope_reason(company: dict[str, Any]) -> str | None:
    if company.get("contribuyente_especial") is True:
        return "SPECIAL_TAXPAYER_DEADLINE_NOT_SUPPORTED"
    if company.get("gran_contribuyente") is True:
        return "LARGE_TAXPAYER_HOLIDAY_RULE_NOT_SUPPORTED"
    return None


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

    amount_period_end = _month_after(request.periodo_hasta, 11)
    financial_concepts, financial_records = await _load_amount_inputs(
        session, company_id, request.periodo_desde, amount_period_end
    )

    planned: list[dict[str, Any]] = []
    skipped: dict[tuple[str, str], None] = {}
    for obligation_rows in grouped.values():
        catalog = obligation_rows[0]
        unsupported_scope = _calendar_deadline_scope_reason(company)
        if unsupported_scope is not None:
            skipped[(catalog["codigo"], unsupported_scope)] = None
            continue
        rules = [row for row in obligation_rows if row["regla_obligacion_id"] is not None]
        periodicity = _periodicity_for_company(catalog, company)
        if periodicity == "NO_APLICA":
            skipped[(catalog["codigo"], "PROFILE_PERIODICITY_NOT_APPLICABLE")] = None
            continue
        if periodicity not in {"MENSUAL", "SEMESTRAL", "ANUAL"}:
            skipped[(catalog["codigo"], "UNSUPPORTED_PERIODICITY")] = None
            continue
        if not rules:
            skipped[(catalog["codigo"], "NO_RULE_CONFIGURED")] = None
            continue

        periods = fiscal_periods(request.periodo_desde, request.periodo_hasta, periodicity)
        if not periods:
            skipped[(catalog["codigo"], "UNSUPPORTED_PERIODICITY")] = None
            continue
        for period, period_end in periods:
            result = _rule_evaluation(rules, company, period, parameter_rows)
            if result["state"] != "APLICA":
                skipped[(catalog["codigo"], str(result["reason"] or result["state"]))] = None
                continue
            selected_rule = next(
                row for row in rules if str(row["regla_obligacion_id"]) == result["rule_id"]
            )
            formula = str(selected_rule["formula_fecha"] or "").strip()
            due_month = expected_due_month(period, periodicity, formula)
            if due_month is None:
                skipped[(catalog["codigo"], "DATE_FORMULA_OR_PERIODICITY_UNSUPPORTED")] = None
                continue
            try:
                digit = ninth_digit(str(company["ruc"]))
            except ValueError:
                skipped[(catalog["codigo"], "INVALID_COMPANY_RUC")] = None
                continue
            day_table = effective_parameter(parameter_rows, _DAY_TABLE_CODE, due_month)
            holiday_parameter = effective_parameter_row(
                parameter_rows, _HOLIDAY_CALENDAR_CODE, due_month
            )
            deadline = compute_obligation_deadline(
                period_start=period,
                periodicity=periodicity,
                formula=formula,
                ninth_digit=digit,
                day_table=day_table,
                holiday_calendar=holiday_parameter["valor"] if holiday_parameter else None,
                province=str(company.get("provincia") or ""),
                city=str(company.get("ciudad") or ""),
            )
            if (
                deadline.status != "CALCULADA"
                or deadline.due_date is None
                or deadline.unadjusted_due_date is None
            ):
                skipped[
                    (
                        catalog["codigo"],
                        deadline.reason_code or "DEADLINE_UNAVAILABLE",
                    )
                ] = None
                continue
            if holiday_parameter is None:
                skipped[(catalog["codigo"], "MISSING_HOLIDAY_CALENDAR")] = None
                continue
            amount = calculate_obligation_amount(
                allowed=bool(catalog["permite_monto_estimado"]),
                rule=selected_rule,
                period_start=period,
                period_end=period_end,
                parameter_rows=parameter_rows,
                concepts=financial_concepts,
                records=financial_records,
            )
            planned.append(
                {
                    "empresa_id": str(company_id),
                    "obligacion_id": str(catalog["obligacion_id"]),
                    "regla_obligacion_id": str(selected_rule["regla_obligacion_id"]),
                    "periodo": period.isoformat(),
                    "periodo_hasta": period_end.isoformat(),
                    "periodicidad_aplicada": periodicity,
                    "fecha_limite": deadline.due_date.isoformat(),
                    "fecha_calculada": deadline.unadjusted_due_date.isoformat(),
                    "motivo_ajuste": deadline.adjustment_reason,
                    "parametro_feriados_id": str(holiday_parameter["parametro_normativo_id"]),
                    "base_calculo": str(amount.base) if amount.base is not None else None,
                    "monto_estimado": str(amount.amount) if amount.amount is not None else None,
                    "estado_monto": amount.status,
                    "traza_monto": amount.trace,
                }
            )

    created_count = 0
    recalculated_count = 0
    if planned:
        inserted = await session.execute(
            _INSERT_GENERATED, {"items": json.dumps(planned, separators=(",", ":"))}
        )
        returned = inserted.mappings().all()
        created_count = sum(1 for row in returned if row["nueva"])
        recalculated_count = len(returned) - created_count
    return GenerateObligationsResponse(
        created_count=created_count,
        recalculated_count=recalculated_count,
        existing_count=len(planned) - created_count - recalculated_count,
        skipped=[{"codigo": code, "reason": reason} for code, reason in sorted(skipped)],
    )


async def list_company_obligations(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    due_start: date,
    due_end: date,
    as_of: date,
) -> dict[str, Any]:
    if due_start.day != 1 or due_end.day != monthrange(due_end.year, due_end.month)[1]:
        raise UnprocessableError(
            "OBLIGATION_DUE_DATE_RANGE_INVALID",
            "El rango debe iniciar el primer día y terminar el último día de cada mes.",
        )
    months = (due_end.year - due_start.year) * 12 + due_end.month - due_start.month
    if months < 0 or months > 11:
        raise UnprocessableError(
            "OBLIGATION_DUE_DATE_RANGE_INVALID",
            "El rango debe abarcar entre uno y doce meses de vencimientos.",
        )
    await _company(session, user_id, company_id)
    rows = (
        await session.execute(
            _LIST_INSTANCES,
            {
                "company_id": company_id,
                "due_start": due_start,
                "due_end": due_end,
            },
        )
    ).mappings()
    items: list[dict[str, Any]] = []
    for row in rows:
        item = dict(row)
        if item["retirada_perfil_en"] is not None or item["estado"] == "NO_APLICA":
            item["estado"] = "NO_APLICA"
        elif item["fecha_cumplimiento"] is not None:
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
        "fecha_limite_desde": due_start,
        "fecha_limite_hasta": due_end,
        "items": items,
    }


async def get_company_obligation(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    obligation_id: UUID,
    as_of: date,
) -> dict[str, Any]:
    """Read one instance by its identity, independent of the calendar date window."""
    await _company(session, user_id, company_id)
    row = (
        (
            await session.execute(
                _GET_INSTANCE,
                {"company_id": company_id, "obligation_id": obligation_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "OBLIGATION_INSTANCE_NOT_FOUND", "No encontramos la obligación solicitada."
        )
    item = dict(row)
    if item["retirada_perfil_en"] is not None or item["estado"] == "NO_APLICA":
        item["estado"] = "NO_APLICA"
    elif item["fecha_cumplimiento"] is not None:
        item["estado"] = "CUMPLIDA"
    elif item["fecha_limite"] < as_of:
        item["estado"] = "VENCIDA"
    elif (item["fecha_limite"] - as_of).days <= 15:
        item["estado"] = "PROXIMA"
    else:
        item["estado"] = "PENDIENTE"
    item["id"] = str(item.pop("obligacion_empresa_id"))
    return item


async def reconcile_company_obligations(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    effective_on: date,
) -> int:
    """Retire only open future cycles that a confirmed profile makes inapplicable.

    Completed cycles and fiscal periods that ended before the profile change are
    preserved. An event with a minimal profile snapshot is written with each
    state transition so repeated profile saves remain idempotent and auditable.
    """
    company = await _company(session, user_id, company_id)
    rule_rows = [dict(row) for row in (await session.execute(_CATALOG_AND_RULES)).mappings()]
    parameter_rows = [dict(row) for row in (await session.execute(_PARAMETERS)).mappings()]
    grouped: dict[UUID, list[dict[str, Any]]] = {}
    by_code: dict[UUID, str] = {}
    for row in rule_rows:
        grouped.setdefault(row["obligacion_id"], []).append(row)
        by_code[row["obligacion_id"]] = str(row["codigo"])

    candidates = (
        await session.execute(
            _PROFILE_RECONCILIATION_CANDIDATES,
            {"company_id": company_id, "effective_on": effective_on},
        )
    ).mappings()
    profile_snapshot = json.dumps(
        {
            key: str(company.get(key)) if isinstance(company.get(key), UUID) else company.get(key)
            for key in (
                "tipo_contribuyente_id",
                "estructura_societaria_id",
                "actividad_economica_id",
                "tamano_empresa",
                "lleva_contabilidad",
                "declara_impuestos",
                "agente_retencion",
                "periodicidad_iva",
            )
        },
        separators=(",", ":"),
    )
    retired = 0
    for candidate in candidates:
        catalog = grouped.get(candidate["obligacion_id"], [])
        if not catalog:
            continue
        periodicity = _periodicity_for_company(catalog[0], company)
        reason: str | None = None
        if periodicity == "NO_APLICA":
            reason = "PROFILE_PERIODICITY_NOT_APPLICABLE"
        elif periodicity != candidate["periodicidad_aplicada"]:
            reason = "PROFILE_PERIODICITY_CHANGED"
        else:
            selected_rule = next(
                (
                    row
                    for row in catalog
                    if row["regla_obligacion_id"] == candidate["regla_obligacion_id"]
                ),
                None,
            )
            if (
                selected_rule is not None
                and selected_rule["rule_active"] is True
                and selected_rule["estado_publicacion"] == "PUBLICADA"
            ):
                rule = dict(selected_rule)
                rule["activo"] = rule["rule_active"]
                parameters = {
                    code: value
                    for code in referenced_parameter_codes(rule)
                    if (value := effective_parameter(parameter_rows, code, candidate["periodo"]))
                    is not None
                }
                evaluation = evaluate_rule(
                    rule,
                    company,
                    candidate["periodo"],
                    parameters=parameters,
                )
                if (
                    evaluation.state is Applicability.DOES_NOT_APPLY
                    and evaluation.reason == "PROFILE_MISMATCH"
                ):
                    reason = "PROFILE_MISMATCH"
        if reason is None:
            continue
        instance_id = (
            await session.execute(
                _RETIRE_PROFILE_OBLIGATION,
                {
                    "company_id": company_id,
                    "instance_id": candidate["obligacion_empresa_id"],
                    "effective_on": effective_on,
                    "reason": reason,
                },
            )
        ).scalar_one_or_none()
        if instance_id is None:
            continue
        await session.execute(
            _INSERT_PROFILE_RECONCILIATION,
            {
                "company_id": company_id,
                "instance_id": instance_id,
                "user_id": user_id,
                "rule_id": candidate["regla_obligacion_id"],
                "effective_on": effective_on,
                "reason": reason,
                "profile_snapshot": profile_snapshot,
            },
        )
        retired += 1
    return retired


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
