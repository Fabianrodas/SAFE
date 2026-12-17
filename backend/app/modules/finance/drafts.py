"""Create and update owned financial drafts with exact decimal validation."""

import json
from collections.abc import Mapping, Sequence
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnprocessableError,
)
from app.modules.finance.indicators import calculate_and_persist_indicators

BALANCE_TOLERANCE_USD = Decimal("1.00")
ECUADOR_TIMEZONE = ZoneInfo("America/Guayaquil")
NO_ACTIVITY_BALANCE_CODES = frozenset(
    {
        "EFECTIVO",
        "CUENTAS_COBRAR",
        "INVENTARIOS",
        "OTROS_ACTIVOS_CORRIENTES",
        "ACTIVO_FIJO_NETO",
        "OTROS_ACTIVOS_NO_CORRIENTES",
        "CUENTAS_PAGAR",
        "DEUDA_CORTO_PLAZO",
        "OTROS_PASIVOS_CORRIENTES",
        "DEUDA_LARGO_PLAZO",
        "OTROS_PASIVOS_NO_CORRIENTES",
        "CAPITAL_SOCIAL",
        "RESULTADOS_ACUMULADOS",
    }
)
NO_ACTIVITY_MOVEMENT_CODES = frozenset(
    {
        "INGRESOS_OPERACIONALES",
        "OTROS_INGRESOS",
        "COSTO_VENTAS",
        "GASTOS_ADMINISTRACION",
        "GASTOS_VENTAS",
        "OTROS_GASTOS_OPERACIONALES",
        "GASTOS_FINANCIEROS",
        "IMPUESTO_RENTA",
        "FLUJO_OPERACION",
        "FLUJO_INVERSION",
        "FLUJO_FINANCIAMIENTO",
        "COMPRAS_PERIODO",
        "CAPEX",
        "DEPRECIACION",
        "COSTO_LABORAL",
        "GASTO_ID",
        "UNIDADES_VENDIDAS",
    }
)
FINANCIAL_CLOSE_REQUIRED_CODES = NO_ACTIVITY_BALANCE_CODES | frozenset(
    {
        "INGRESOS_OPERACIONALES",
        "OTROS_INGRESOS",
        "COSTO_VENTAS",
        "GASTOS_ADMINISTRACION",
        "GASTOS_VENTAS",
        "OTROS_GASTOS_OPERACIONALES",
        "GASTOS_FINANCIEROS",
        "IMPUESTO_RENTA",
    }
)

FIXED_COLUMNS: dict[str, str] = {
    "EFECTIVO": "efectivo_equivalentes",
    "CUENTAS_COBRAR": "cuentas_por_cobrar",
    "INVENTARIOS": "inventarios",
    "OTROS_ACTIVOS_CORRIENTES": "otros_activos_corrientes",
    "ACTIVO_FIJO_NETO": "activo_fijo_neto",
    "OTROS_ACTIVOS_NO_CORRIENTES": "otros_activos_no_corrientes",
    "CUENTAS_PAGAR": "cuentas_por_pagar",
    "DEUDA_CORTO_PLAZO": "deuda_corto_plazo",
    "OTROS_PASIVOS_CORRIENTES": "otros_pasivos_corrientes",
    "DEUDA_LARGO_PLAZO": "deuda_largo_plazo",
    "OTROS_PASIVOS_NO_CORRIENTES": "otros_pasivos_no_corrientes",
    "CAPITAL_SOCIAL": "capital_social",
    "RESULTADOS_ACUMULADOS": "resultados_acumulados",
    "INGRESOS_OPERACIONALES": "ingresos_operacionales",
    "OTROS_INGRESOS": "otros_ingresos",
    "COSTO_VENTAS": "costo_ventas",
    "GASTOS_ADMINISTRACION": "gastos_administracion",
    "GASTOS_VENTAS": "gastos_ventas",
    "OTROS_GASTOS_OPERACIONALES": "otros_gastos_operacionales",
    "GASTOS_FINANCIEROS": "gastos_financieros",
    "IMPUESTO_RENTA": "impuesto_renta",
    "FLUJO_OPERACION": "flujo_operacion",
    "FLUJO_INVERSION": "flujo_inversion",
    "FLUJO_FINANCIAMIENTO": "flujo_financiamiento",
    "COMPRAS_PERIODO": "compras_periodo",
}

NON_NEGATIVE_FIXED = frozenset(
    {
        "EFECTIVO",
        "CUENTAS_COBRAR",
        "INVENTARIOS",
        "OTROS_ACTIVOS_CORRIENTES",
        "ACTIVO_FIJO_NETO",
        "OTROS_ACTIVOS_NO_CORRIENTES",
        "CUENTAS_PAGAR",
        "DEUDA_CORTO_PLAZO",
        "OTROS_PASIVOS_CORRIENTES",
        "DEUDA_LARGO_PLAZO",
        "OTROS_PASIVOS_NO_CORRIENTES",
        "CAPITAL_SOCIAL",
        "INGRESOS_OPERACIONALES",
        "COSTO_VENTAS",
        "GASTOS_ADMINISTRACION",
        "GASTOS_VENTAS",
        "OTROS_GASTOS_OPERACIONALES",
        "GASTOS_FINANCIEROS",
        "COMPRAS_PERIODO",
    }
)


def _decimal_value(
    code: str, raw: str, concept: Mapping[Any, Any], *, fixed_column: bool
) -> Decimal:
    try:
        value = Decimal(raw)
    except InvalidOperation as exc:
        raise UnprocessableError(
            "FINANCIAL_VALUE_INVALID",
            "Ingresa un valor numérico válido.",
            field_errors={code: ["invalid"]},
        ) from exc
    if not value.is_finite():
        raise UnprocessableError(
            "FINANCIAL_VALUE_INVALID",
            "Ingresa un valor numérico finito.",
            field_errors={code: ["invalid"]},
        )

    rule = concept["regla_validacion"]
    if not isinstance(rule, dict):
        rule = {}
    minimum = rule.get("min")
    maximum = rule.get("max")
    scale = 2 if fixed_column else 4
    precision = 18
    exponent = value.as_tuple().exponent
    fractional_digits = max(0, -exponent) if isinstance(exponent, int) else 0
    integer_digits = max(0, value.adjusted() + 1) if value else 0
    invalid = fractional_digits > scale or integer_digits > precision - scale
    invalid = invalid or (minimum is not None and value < Decimal(str(minimum)))
    invalid = invalid or (maximum is not None and value > Decimal(str(maximum)))
    invalid = invalid or (code in NON_NEGATIVE_FIXED and value < 0)
    invalid = invalid or (concept["tipo_dato"] == "ENTERO" and value != value.to_integral_value())
    if invalid:
        raise UnprocessableError(
            "FINANCIAL_VALUE_OUT_OF_RANGE",
            "El valor no cumple el rango o precisión permitidos.",
            field_errors={code: ["out_of_range"]},
        )
    return value


async def _company_context(session: AsyncSession, user_id: UUID, company_id: UUID) -> RowMapping:
    row = (
        (
            await session.execute(
                text(
                    "SELECT role.codigo AS role, company.empresa_id, "
                    "activity.cluster_predeterminado_id AS cluster_id, cluster.codigo AS cluster "
                    "FROM public.usuario user_account "
                    "JOIN public.rol role ON role.rol_id=user_account.rol_id AND role.activo "
                    "JOIN public.empresa company ON company.usuario_id=user_account.usuario_id "
                    "AND company.empresa_id=:company_id AND company.estado='ACTIVA' "
                    "JOIN public.actividad_economica activity "
                    "ON activity.actividad_economica_id=company.actividad_economica_id "
                    "JOIN public.cluster_industria cluster "
                    "ON cluster.cluster_id=activity.cluster_predeterminado_id "
                    "WHERE user_account.usuario_id=:user_id AND user_account.estado='ACTIVO' "
                    "AND user_account.deleted_at IS NULL"
                ),
                {"user_id": user_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("FINANCIAL_DRAFT_NOT_FOUND", "No encontramos el borrador solicitado.")
    if row["role"] != "EMPRESA":
        raise ForbiddenError(
            "FINANCIAL_DRAFT_FORBIDDEN", "Solo una cuenta Empresa puede guardar borradores."
        )
    return row


async def get_company_financial_usage(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> dict[str, int]:
    await _company_context(session, user_id, company_id)
    counts = (
        await session.execute(
            text(
                "SELECT count(*) AS registros,"
                "count(*) FILTER (WHERE estado='VIGENTE') AS vigentes "
                "FROM public.registro_financiero WHERE empresa_id=:company_id"
            ),
            {"company_id": company_id},
        )
    ).one()
    return {"registros": counts.registros, "vigentes": counts.vigentes}


async def _input_concepts(session: AsyncSession, cluster_id: UUID) -> dict[str, RowMapping]:
    rows = (
        await session.execute(
            text(
                "SELECT concept.concepto_financiero_id,concept.codigo,concept.nombre,"
                "concept.tipo_dato,"
                "concept.regla_validacion,(concept.obligatorio OR "
                "COALESCE(cluster_concept.obligatorio,false)) AS obligatorio "
                "FROM public.concepto_financiero concept "
                "LEFT JOIN public.cluster_concepto_financiero cluster_concept "
                "ON cluster_concept.concepto_financiero_id=concept.concepto_financiero_id "
                "AND cluster_concept.cluster_id=:cluster_id "
                "WHERE concept.activo AND (concept.es_universal OR "
                "cluster_concept.cluster_concepto_id IS NOT NULL)"
            ),
            {"cluster_id": cluster_id},
        )
    ).mappings()
    return {str(row["codigo"]): row for row in rows}


async def _record_values_by_id(
    session: AsyncSession, record_ids: list[UUID]
) -> dict[UUID, dict[str, str]]:
    records = (
        await session.execute(
            text(
                "SELECT registro_financiero_id,efectivo_equivalentes,cuentas_por_cobrar,"
                "inventarios,otros_activos_corrientes,"
                "activo_fijo_neto,otros_activos_no_corrientes,cuentas_por_pagar,deuda_corto_plazo,"
                "otros_pasivos_corrientes,deuda_largo_plazo,otros_pasivos_no_corrientes,capital_social,"
                "resultados_acumulados,ingresos_operacionales,otros_ingresos,costo_ventas,"
                "gastos_administracion,gastos_ventas,otros_gastos_operacionales,gastos_financieros,"
                "impuesto_renta,flujo_operacion,flujo_inversion,flujo_financiamiento,"
                "compras_periodo,conceptos_ingresados "
                "FROM public.registro_financiero WHERE registro_financiero_id=ANY(:ids)"
            ),
            {"ids": record_ids},
        )
    ).mappings()
    values_by_id: dict[UUID, dict[str, str]] = {}
    for record in records:
        entered_codes = set(record["conceptos_ingresados"] or ())
        values_by_id[record["registro_financiero_id"]] = {
            code: format(record[column], "f")
            for code, column in FIXED_COLUMNS.items()
            if code in entered_codes and record[column] is not None
        }

    extra_rows = (
        await session.execute(
            text(
                "SELECT financial_value.registro_financiero_id,concept.codigo,"
                "financial_value.valor_numerico,financial_value.valor_texto "
                "FROM public.valor_financiero financial_value "
                "JOIN public.concepto_financiero concept USING (concepto_financiero_id) "
                "WHERE financial_value.registro_financiero_id=ANY(:ids)"
            ),
            {"ids": record_ids},
        )
    ).mappings()
    for item in extra_rows:
        values_by_id[item["registro_financiero_id"]][str(item["codigo"])] = (
            str(item["valor_texto"])
            if item["valor_texto"] is not None
            else format(item["valor_numerico"], "f")
        )
    return values_by_id


async def _record_values(session: AsyncSession, record_id: UUID) -> dict[str, str]:
    return (await _record_values_by_id(session, [record_id]))[record_id]


def _draft_payload(row: RowMapping, values: dict[str, str]) -> dict[str, object]:
    period = row["periodo"]
    current_month = datetime.now(ECUADOR_TIMEZONE).date().replace(day=1)
    period_closed = period < current_month
    no_activity = bool(row["sin_actividad"])
    close_complete = bool(row["cierre_completo"])
    quality = (
        "BORRADOR"
        if row["estado"] == "BORRADOR"
        else "PERIODO_ABIERTO"
        if not period_closed
        else "CIERRE_INCOMPLETO"
        if not close_complete
        else "SIN_ACTIVIDAD_CONFIRMADA"
        if no_activity
        else "CIERRE_CONFIRMADO"
    )
    return {
        "id": str(row["registro_financiero_id"]),
        "empresa_id": str(row["empresa_id"]),
        "periodo": period.isoformat(),
        "periodo_cerrado": period_closed,
        "sin_actividad": no_activity,
        "cierre_completo": close_complete,
        "calidad_datos": quality,
        "version": row["version"],
        "revision_borrador": row["revision_borrador"],
        "estado": row["estado"],
        "cluster": row["cluster"],
        "utilidad_neta": format(row["utilidad_neta"], "f"),
        "descuadre_balance": format(row["descuadre_balance"], "f"),
        "balance_cuadrado": row["balance_cuadrado"],
        "observaciones": row["observaciones"],
        "valores": values,
    }


async def _draft_response(session: AsyncSession, row: RowMapping) -> dict[str, object]:
    return _draft_payload(row, await _record_values(session, row["registro_financiero_id"]))


async def financial_records_payload(
    session: AsyncSession, rows: Sequence[RowMapping]
) -> list[dict[str, object]]:
    if not rows:
        return []
    values_by_id = await _record_values_by_id(
        session, [row["registro_financiero_id"] for row in rows]
    )
    return [_draft_payload(row, values_by_id[row["registro_financiero_id"]]) for row in rows]


async def _load_draft(session: AsyncSession, draft_id: UUID, company_id: UUID) -> RowMapping | None:
    return (
        (
            await session.execute(
                text(
                    "SELECT registro_financiero_id,empresa_id,periodo,version,estado,sin_actividad,"
                    "cierre_completo,"
                    "utilidad_neta,"
                    "descuadre_balance,balance_cuadrado,observaciones,revision_borrador,"
                    "cluster.codigo AS cluster "
                    "FROM public.registro_financiero record "
                    "JOIN public.cluster_industria cluster "
                    "ON cluster.cluster_id=record.cluster_id_snapshot "
                    "WHERE registro_financiero_id=:draft_id AND empresa_id=:company_id "
                    "AND estado='BORRADOR'"
                ),
                {"draft_id": draft_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )


async def save_financial_draft(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    period: date,
    values: dict[str, str],
    observations: str | None,
    *,
    deleted_codes: list[str] | None = None,
    expected_revision: int | None = None,
    sin_actividad: bool = False,
) -> dict[str, object]:
    if period.day != 1:
        raise UnprocessableError(
            "FINANCIAL_PERIOD_INVALID",
            "El periodo debe ser el primer día del mes.",
            field_errors={"periodo": ["invalid"]},
        )
    if observations is not None and len(observations) > 2000:
        raise UnprocessableError(
            "FINANCIAL_OBSERVATIONS_TOO_LONG", "Las observaciones admiten hasta 2000 caracteres."
        )

    company = await _company_context(session, user_id, company_id)
    cluster_id = company["cluster_id"]
    if not isinstance(cluster_id, UUID):
        raise RuntimeError("La empresa no tiene un cluster financiero válido")
    concepts = await _input_concepts(session, cluster_id)
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"financial-draft:{company_id}:{period.isoformat()}"},
    )
    current = (
        (
            await session.execute(
                text(
                    "SELECT registro_financiero_id,revision_borrador "
                    "FROM public.registro_financiero "
                    "WHERE empresa_id=:company_id AND periodo=:period "
                    "AND estado='BORRADOR' FOR UPDATE"
                ),
                {"company_id": company_id, "period": period},
            )
        )
        .mappings()
        .one_or_none()
    )

    if current is not None and expected_revision is not None:
        if int(current["revision_borrador"]) != expected_revision:
            raise ConflictError(
                "FINANCIAL_DRAFT_VERSION_CONFLICT",
                "Este borrador cambió desde que lo abriste. Recárgalo para conservar "
                "la versión más reciente.",
            )
        record_id = current["registro_financiero_id"]
        existing_values = await _record_values(session, record_id)
        next_revision = expected_revision + 1
    elif current is not None:
        record_id = current["registro_financiero_id"]
        existing_values = await _record_values(session, record_id)
        next_revision = int(current["revision_borrador"]) + 1
    else:
        if expected_revision is not None:
            raise ConflictError(
                "FINANCIAL_DRAFT_VERSION_CONFLICT",
                "El borrador ya no está disponible. Recarga los periodos financieros "
                "antes de continuar.",
            )
        record_id = None
        existing_values = {}
        next_revision = 1

    delete_set = set(deleted_codes or ())
    if delete_set & set(values):
        raise UnprocessableError(
            "FINANCIAL_VALUE_CHANGE_CONFLICT",
            "Un concepto no se puede guardar y eliminar a la vez.",
        )

    normalized: dict[str, Decimal | str] = {}
    for code, raw in values.items():
        concept = concepts.get(code)
        if concept is None:
            # A code absent from the active schema may only travel unchanged
            # with an older draft; it cannot be introduced or silently edited.
            if existing_values.get(code) == raw:
                continue
            raise UnprocessableError(
                "FINANCIAL_CONCEPT_INVALID",
                "El concepto no está disponible para esta empresa.",
                field_errors={code: ["not_available"]},
            )
        data_type = str(concept["tipo_dato"])
        if code in FIXED_COLUMNS and data_type != "NUMERICO":
            raise UnprocessableError(
                "FINANCIAL_CONCEPT_INVALID",
                "Este rubro forma parte de los cálculos contables y debe tener unidad monetaria.",
                field_errors={code: ["incompatible_type"]},
            )
        if data_type == "TEXTO":
            content = raw.strip()
            rules = concept["regla_validacion"]
            rules = rules if isinstance(rules, dict) else {}
            configured_limit = rules.get("max_length", 2000)
            maximum_length = (
                min(configured_limit, 2000)
                if isinstance(configured_limit, int) and not isinstance(configured_limit, bool)
                else 2000
            )
            if not content or len(content) > maximum_length:
                raise UnprocessableError(
                    "FINANCIAL_VALUE_OUT_OF_RANGE",
                    "El texto debe tener entre 1 y 2000 caracteres, según el límite del rubro.",
                    field_errors={code: ["out_of_range"]},
                )
            normalized[code] = content
        elif data_type in ("NUMERICO", "ENTERO", "PORCENTAJE"):
            normalized[code] = _decimal_value(
                code, raw, concept, fixed_column=code in FIXED_COLUMNS
            )
        else:
            raise UnprocessableError(
                "FINANCIAL_CONCEPT_INVALID",
                "El tipo de este rubro no es compatible con la carga financiera.",
                field_errors={code: ["unsupported_type"]},
            )

    final_values = dict(existing_values)
    for code in delete_set:
        final_values.pop(code, None)
    final_values.update({code: str(value) for code, value in normalized.items()})
    missing = [
        code
        for code, concept in concepts.items()
        if concept["obligatorio"] and code not in final_values
    ]
    if missing:
        raise UnprocessableError(
            "FINANCIAL_REQUIRED_INPUT_MISSING",
            "Completa los conceptos obligatorios antes de guardar.",
            field_errors={code: ["required"] for code in missing},
        )

    normalized_fixed: dict[str, Decimal | None] = {}
    for code, column in FIXED_COLUMNS.items():
        if code in final_values:
            try:
                normalized_fixed[column] = Decimal(final_values[code])
            except InvalidOperation as exc:
                raise RuntimeError(
                    f"El valor contable guardado para {code} no es numérico"
                ) from exc
        else:
            normalized_fixed[column] = (
                None
                if column in {"flujo_operacion", "flujo_inversion", "flujo_financiamiento"}
                else Decimal(0)
            )
    fixed_codes = sorted(set(FIXED_COLUMNS) & set(final_values))
    fixed_codes_json = json.dumps(fixed_codes, separators=(",", ":"))
    net_income = (
        (normalized_fixed["ingresos_operacionales"] or Decimal(0))
        + (normalized_fixed["otros_ingresos"] or Decimal(0))
        - (normalized_fixed["costo_ventas"] or Decimal(0))
        - (normalized_fixed["gastos_administracion"] or Decimal(0))
        - (normalized_fixed["gastos_ventas"] or Decimal(0))
        - (normalized_fixed["otros_gastos_operacionales"] or Decimal(0))
        - (normalized_fixed["gastos_financieros"] or Decimal(0))
        - (normalized_fixed["impuesto_renta"] or Decimal(0))
    )
    if record_id is None:
        record_id = (
            await session.execute(
                text(
                    "INSERT INTO public.registro_financiero "
                    "(empresa_id,cluster_id_snapshot,periodo,estado,sin_actividad,utilidad_neta,"
                    "observaciones,"
                    "efectivo_equivalentes,cuentas_por_cobrar,inventarios,otros_activos_corrientes,"
                    "activo_fijo_neto,otros_activos_no_corrientes,cuentas_por_pagar,deuda_corto_plazo,"
                    "otros_pasivos_corrientes,deuda_largo_plazo,otros_pasivos_no_corrientes,capital_social,"
                    "resultados_acumulados,ingresos_operacionales,otros_ingresos,costo_ventas,"
                    "gastos_administracion,gastos_ventas,otros_gastos_operacionales,"
                    "gastos_financieros,"
                    "impuesto_renta,flujo_operacion,flujo_inversion,flujo_financiamiento,"
                    "compras_periodo,conceptos_ingresados,revision_borrador) "
                    "VALUES (:company_id,:cluster_id,:period,'BORRADOR',:sin_actividad,:net_income,"
                    ":observations,"
                    ":efectivo_equivalentes,:cuentas_por_cobrar,:inventarios,:otros_activos_corrientes,"
                    ":activo_fijo_neto,:otros_activos_no_corrientes,:cuentas_por_pagar,:deuda_corto_plazo,"
                    ":otros_pasivos_corrientes,:deuda_largo_plazo,:otros_pasivos_no_corrientes,:capital_social,"
                    ":resultados_acumulados,:ingresos_operacionales,:otros_ingresos,:costo_ventas,"
                    ":gastos_administracion,:gastos_ventas,:otros_gastos_operacionales,:gastos_financieros,"
                    ":impuesto_renta,:flujo_operacion,:flujo_inversion,:flujo_financiamiento,"
                    ":compras_periodo,CAST(:fixed_codes AS jsonb),:revision) "
                    "RETURNING registro_financiero_id"
                ),
                {
                    "company_id": company_id,
                    "cluster_id": cluster_id,
                    "period": period,
                    "net_income": net_income,
                    "observations": observations,
                    "sin_actividad": sin_actividad,
                    **normalized_fixed,
                    "fixed_codes": fixed_codes_json,
                    "revision": next_revision,
                },
            )
        ).scalar_one()
    else:
        if record_id is None:
            raise RuntimeError("El borrador perdió su identificador durante el guardado.")
        await session.execute(
            text(
                "UPDATE public.registro_financiero SET cluster_id_snapshot=:cluster_id,"
                "sin_actividad=:sin_actividad,"
                "utilidad_neta=:net_income,"
                "observaciones=:observations,"
                "efectivo_equivalentes=:efectivo_equivalentes,cuentas_por_cobrar=:cuentas_por_cobrar,"
                "inventarios=:inventarios,otros_activos_corrientes=:otros_activos_corrientes,"
                "activo_fijo_neto=:activo_fijo_neto,otros_activos_no_corrientes=:otros_activos_no_corrientes,"
                "cuentas_por_pagar=:cuentas_por_pagar,deuda_corto_plazo=:deuda_corto_plazo,"
                "otros_pasivos_corrientes=:otros_pasivos_corrientes,deuda_largo_plazo=:deuda_largo_plazo,"
                "otros_pasivos_no_corrientes=:otros_pasivos_no_corrientes,capital_social=:capital_social,"
                "resultados_acumulados=:resultados_acumulados,ingresos_operacionales=:ingresos_operacionales,"
                "otros_ingresos=:otros_ingresos,costo_ventas=:costo_ventas,"
                "gastos_administracion=:gastos_administracion,gastos_ventas=:gastos_ventas,"
                "otros_gastos_operacionales=:otros_gastos_operacionales,gastos_financieros=:gastos_financieros,"
                "impuesto_renta=:impuesto_renta,flujo_operacion=:flujo_operacion,"
                "flujo_inversion=:flujo_inversion,flujo_financiamiento=:flujo_financiamiento,"
                "compras_periodo=:compras_periodo,conceptos_ingresados=CAST(:fixed_codes AS jsonb),"
                "revision_borrador=:revision WHERE registro_financiero_id=:record_id"
            ),
            {
                "record_id": record_id,
                "cluster_id": cluster_id,
                "net_income": net_income,
                "observations": observations,
                "sin_actividad": sin_actividad,
                "fixed_codes": fixed_codes_json,
                "revision": next_revision,
                **normalized_fixed,
            },
        )
    if delete_set and record_id is not None:
        await session.execute(
            text(
                "DELETE FROM public.valor_financiero financial_value "
                "USING public.concepto_financiero concept "
                "WHERE financial_value.concepto_financiero_id=concept.concepto_financiero_id "
                "AND financial_value.registro_financiero_id=:record_id "
                "AND concept.codigo=ANY(CAST(:codes AS varchar[]))"
            ),
            {"record_id": record_id, "codes": list(delete_set - set(FIXED_COLUMNS))},
        )
    complementary = []
    for code, value in normalized.items():
        if code in FIXED_COLUMNS:
            continue
        concept_id = concepts[code]["concepto_financiero_id"]
        await session.execute(
            text(
                "DELETE FROM public.valor_financiero WHERE registro_financiero_id=:record_id "
                "AND concepto_financiero_id=:concept_id"
            ),
            {"record_id": record_id, "concept_id": concept_id},
        )
        complementary.append(
            {
                "record_id": record_id,
                "concept_id": concept_id,
                "numeric_value": value if isinstance(value, Decimal) else None,
                "text_value": value if isinstance(value, str) else None,
            }
        )
    if complementary:
        await session.execute(
            text(
                "INSERT INTO public.valor_financiero "
                "(registro_financiero_id,concepto_financiero_id,valor_numerico,valor_texto) "
                "VALUES (:record_id,:concept_id,:numeric_value,:text_value)"
            ),
            complementary,
        )
    saved = await _load_draft(session, record_id, company_id)
    if saved is None:
        raise RuntimeError("El borrador persistido no se pudo recuperar")
    return await _draft_response(session, saved)


async def list_financial_drafts(
    session: AsyncSession, user_id: UUID, session_id: UUID, active_company_id: UUID | None
) -> list[dict[str, object]]:
    active = (
        (
            await session.execute(
                text(
                    "SELECT role.codigo AS role, company.empresa_id FROM public.usuario account "
                    "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
                    "JOIN public.sesion_usuario session ON session.usuario_id=account.usuario_id "
                    "AND session.sesion_id=:session_id AND NOT session.revocada "
                    "AND session.fecha_cierre IS NULL AND session.fecha_expiracion>now() "
                    "LEFT JOIN public.empresa company "
                    "ON company.empresa_id=:active_company_id "
                    "AND company.usuario_id=account.usuario_id AND company.estado='ACTIVA' "
                    "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
                    "AND account.deleted_at IS NULL"
                ),
                {
                    "user_id": user_id,
                    "session_id": session_id,
                    "active_company_id": active_company_id,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if active is None or active["role"] != "EMPRESA":
        raise ForbiddenError(
            "FINANCIAL_DRAFT_FORBIDDEN", "Solo una cuenta Empresa puede consultar borradores."
        )
    if active["empresa_id"] is None:
        raise ConflictError("COMPANY_REQUIRED", "Selecciona una empresa activa para continuar.")
    rows = (
        await session.execute(
            text(
                "SELECT record.registro_financiero_id,record.empresa_id,record.periodo,"
                "record.version,"
                "record.estado,record.sin_actividad,record.cierre_completo,record.utilidad_neta,"
                "record.descuadre_balance,record.balance_cuadrado,"
                "record.observaciones,record.revision_borrador,cluster.codigo AS cluster "
                "FROM public.registro_financiero record "
                "JOIN public.cluster_industria cluster "
                "ON cluster.cluster_id=record.cluster_id_snapshot "
                "WHERE record.empresa_id=:company_id AND record.estado='BORRADOR' "
                "ORDER BY record.periodo DESC LIMIT 100"
            ),
            {"company_id": active["empresa_id"]},
        )
    ).mappings()
    return await financial_records_payload(session, rows.all())


async def list_financial_records(
    session: AsyncSession, user_id: UUID, session_id: UUID, active_company_id: UUID | None
) -> list[dict[str, object]]:
    active = (
        (
            await session.execute(
                text(
                    "SELECT role.codigo AS role, company.empresa_id FROM public.usuario account "
                    "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
                    "JOIN public.sesion_usuario session ON session.usuario_id=account.usuario_id "
                    "AND session.sesion_id=:session_id AND NOT session.revocada "
                    "AND session.fecha_cierre IS NULL AND session.fecha_expiracion>now() "
                    "LEFT JOIN public.empresa company "
                    "ON company.empresa_id=:active_company_id "
                    "AND company.usuario_id=account.usuario_id AND company.estado='ACTIVA' "
                    "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
                    "AND account.deleted_at IS NULL"
                ),
                {
                    "user_id": user_id,
                    "session_id": session_id,
                    "active_company_id": active_company_id,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if active is None or active["role"] != "EMPRESA":
        raise ForbiddenError(
            "FINANCIAL_DRAFT_FORBIDDEN", "Solo una cuenta Empresa puede consultar registros."
        )
    if active["empresa_id"] is None:
        raise ConflictError("COMPANY_REQUIRED", "Selecciona una empresa activa para continuar.")
    rows = (
        await session.execute(
            text(
                "SELECT record.registro_financiero_id,record.empresa_id,record.periodo,"
                "record.version,record.estado,record.sin_actividad,record.cierre_completo,"
                "record.utilidad_neta,"
                "record.descuadre_balance,"
                "record.balance_cuadrado,record.observaciones,record.revision_borrador,"
                "cluster.codigo AS cluster "
                "FROM public.registro_financiero record "
                "JOIN public.cluster_industria cluster "
                "ON cluster.cluster_id=record.cluster_id_snapshot "
                "WHERE record.empresa_id=:company_id "
                "ORDER BY record.periodo DESC,record.version DESC LIMIT 100"
            ),
            {"company_id": active["empresa_id"]},
        )
    ).mappings()
    return await financial_records_payload(session, rows.all())


async def list_company_financial_indicator_history(
    session: AsyncSession, user_id: UUID, company_id: UUID, limit: int
) -> list[dict[str, object]]:
    """Return immutable, saved indicator values for recent confirmed periods."""
    await _company_context(session, user_id, company_id)
    rows = (
        await session.execute(
            text(
                "WITH current_records AS ("
                "SELECT DISTINCT ON (periodo) registro_financiero_id,periodo,version,estado "
                "FROM public.registro_financiero WHERE empresa_id=:company_id "
                "AND estado='VIGENTE' AND cierre_completo "
                "AND periodo < date_trunc('month',CURRENT_TIMESTAMP AT TIME ZONE "
                "'America/Guayaquil')::date "
                "ORDER BY periodo DESC,version DESC), recent_records AS ("
                "SELECT registro_financiero_id,periodo,version,estado "
                "FROM current_records ORDER BY periodo DESC LIMIT :limit) "
                "SELECT record.registro_financiero_id,record.periodo,record.version,"
                "record.estado,indicator.codigo,"
                "COALESCE(result.factor_snapshot,indicator.factor::text) AS factor,"
                "COALESCE(result.nombre_snapshot,indicator.nombre) AS nombre,"
                "CASE WHEN result.metadata_snapshot_completa THEN result.descripcion_snapshot "
                "ELSE indicator.descripcion END AS descripcion,"
                "CASE WHEN result.metadata_snapshot_completa THEN result.unidad_snapshot "
                "ELSE indicator.unidad END AS unidad,result.valor,"
                "result.semaforo::text AS semaforo,"
                "result.estado_calculo,result.version_formula,result.formula_snapshot,"
                "result.magnitudes_snapshot,result.metadata_snapshot_completa,"
                "CASE WHEN result.metadata_snapshot_completa THEN "
                "result.umbral_bueno_snapshot END "
                "AS umbral_bueno,"
                "CASE WHEN result.metadata_snapshot_completa THEN "
                "result.umbral_regular_snapshot END "
                "AS umbral_regular,"
                "CASE WHEN result.metadata_snapshot_completa THEN "
                "result.mejor_si_mayor_snapshot END "
                "AS mejor_si_mayor "
                "FROM recent_records record "
                "LEFT JOIN public.resultado_indicador result "
                "USING (registro_financiero_id) "
                "LEFT JOIN public.indicador indicator USING (indicador_id) "
                "ORDER BY record.periodo DESC,record.version DESC,"
                "indicator.factor,indicator.codigo"
            ),
            {"company_id": company_id, "limit": limit},
        )
    ).mappings()
    history: dict[UUID, dict[str, object]] = {}
    for row in rows:
        record_id = row["registro_financiero_id"]
        item = history.setdefault(
            record_id,
            {
                "id": str(record_id),
                "periodo": row["periodo"].isoformat(),
                "version": row["version"],
                "estado": row["estado"],
                "indicadores": [],
            },
        )
        if row["codigo"] is not None:
            indicadores = item["indicadores"]
            if isinstance(indicadores, list):
                indicadores.append(
                    {
                        "codigo": str(row["codigo"]),
                        "valor": str(row["valor"]) if row["valor"] is not None else None,
                        "semaforo": row["semaforo"],
                        "estado_calculo": row["estado_calculo"],
                        "factor": row["factor"],
                        "nombre": row["nombre"],
                        "descripcion": row["descripcion"],
                        "unidad": row["unidad"],
                        "version_formula": row["version_formula"],
                        "formula": row["formula_snapshot"],
                        "magnitudes": row["magnitudes_snapshot"],
                        "metadata_snapshot_completa": bool(row["metadata_snapshot_completa"]),
                        "fecha_corte": row["periodo"].isoformat(),
                        "umbral_bueno": row["umbral_bueno"],
                        "umbral_regular": row["umbral_regular"],
                        "mejor_si_mayor": row["mejor_si_mayor"],
                    }
                )
    return list(history.values())


async def get_financial_record_history(
    session: AsyncSession, user_id: UUID, company_id: UUID, record_id: UUID
) -> list[dict[str, object]]:
    """Return every confirmed version of the month containing this record."""
    await _company_context(session, user_id, company_id)
    period = await session.scalar(
        text(
            "SELECT periodo FROM public.registro_financiero "
            "WHERE registro_financiero_id=:record_id AND empresa_id=:company_id"
        ),
        {"record_id": record_id, "company_id": company_id},
    )
    if period is None:
        raise NotFoundError("FINANCIAL_RECORD_NOT_FOUND", "No encontramos el registro solicitado.")

    rows = (
        await session.execute(
            text(
                "SELECT record.registro_financiero_id,record.version,record.estado,"
                "record.created_at,record.updated_at,next.version AS replaced_by_version "
                "FROM public.registro_financiero record "
                "LEFT JOIN public.registro_financiero next "
                "ON next.empresa_id=record.empresa_id AND next.periodo=record.periodo "
                "AND next.version=record.version+1 "
                "AND next.estado IN ('VIGENTE','REEMPLAZADO') "
                "WHERE record.empresa_id=:company_id AND record.periodo=:period "
                "AND record.estado IN ('VIGENTE','REEMPLAZADO') "
                "ORDER BY record.version"
            ),
            {"company_id": company_id, "period": period},
        )
    ).mappings()

    return [
        {
            "id": str(row["registro_financiero_id"]),
            "version": row["version"],
            "estado": row["estado"],
            "creado_en": row["created_at"].isoformat(),
            "reemplazado_en": (
                row["updated_at"].isoformat() if row["estado"] == "REEMPLAZADO" else None
            ),
            "sustituido_por_version": (
                row["replaced_by_version"] if row["estado"] == "REEMPLAZADO" else None
            ),
        }
        for row in rows
    ]


async def get_financial_draft(
    session: AsyncSession, user_id: UUID, company_id: UUID, draft_id: UUID
) -> dict[str, object]:
    await _company_context(session, user_id, company_id)
    row = await _load_draft(session, draft_id, company_id)
    if row is None:
        raise NotFoundError("FINANCIAL_DRAFT_NOT_FOUND", "No encontramos el borrador solicitado.")
    return await _draft_response(session, row)


async def get_financial_record(
    session: AsyncSession, user_id: UUID, company_id: UUID, record_id: UUID
) -> dict[str, object]:
    await _company_context(session, user_id, company_id)
    row = (
        (
            await session.execute(
                text(
                    "SELECT record.registro_financiero_id,record.empresa_id,record.periodo,"
                    "record.version,record.estado,record.sin_actividad,record.cierre_completo,"
                    "record.utilidad_neta,"
                    "record.descuadre_balance,"
                    "record.balance_cuadrado,record.observaciones,record.revision_borrador,"
                    "record.cluster_id_snapshot,"
                    "cluster.codigo AS cluster "
                    "FROM public.registro_financiero record "
                    "JOIN public.cluster_industria cluster "
                    "ON cluster.cluster_id=record.cluster_id_snapshot "
                    "WHERE record.registro_financiero_id=:record_id "
                    "AND record.empresa_id=:company_id"
                ),
                {"record_id": record_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("FINANCIAL_RECORD_NOT_FOUND", "No encontramos el registro solicitado.")
    return await _draft_response(session, row)


async def confirm_financial_record(
    session: AsyncSession, user_id: UUID, company_id: UUID, record_id: UUID
) -> dict[str, object]:
    await _company_context(session, user_id, company_id)
    period = await session.scalar(
        text(
            "SELECT periodo FROM public.registro_financiero "
            "WHERE registro_financiero_id=:record_id AND empresa_id=:company_id"
        ),
        {"record_id": record_id, "company_id": company_id},
    )
    if period is None:
        raise NotFoundError("FINANCIAL_DRAFT_NOT_FOUND", "No encontramos el borrador solicitado.")
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"financial-draft:{company_id}:{period.isoformat()}"},
    )
    current = (
        (
            await session.execute(
                text(
                    "SELECT record.registro_financiero_id,record.empresa_id,record.periodo,"
                    "record.version,record.estado,record.sin_actividad,record.cierre_completo,"
                    "record.utilidad_neta,"
                    "record.descuadre_balance,"
                    "record.balance_cuadrado,record.observaciones,record.revision_borrador,"
                    "record.cluster_id_snapshot,"
                    "cluster.codigo AS cluster "
                    "FROM public.registro_financiero record "
                    "JOIN public.cluster_industria cluster "
                    "ON cluster.cluster_id=record.cluster_id_snapshot "
                    "WHERE record.registro_financiero_id=:record_id "
                    "AND record.empresa_id=:company_id FOR UPDATE OF record"
                ),
                {"record_id": record_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if current is None:
        raise NotFoundError("FINANCIAL_DRAFT_NOT_FOUND", "No encontramos el borrador solicitado.")
    state = current["estado"]
    if state == "VIGENTE":
        if not current["cierre_completo"]:
            raise ConflictError(
                "FINANCIAL_RECORD_INCOMPLETE",
                "Este registro antiguo conserva datos incompletos y no se puede usar como cierre. "
                "Registra los datos faltantes en una nueva carga.",
            )
        indicators = await calculate_and_persist_indicators(
            session, record_id, current["cluster_id_snapshot"]
        )
        return {**await _draft_response(session, current), "indicadores": indicators}
    if state == "REEMPLAZADO":
        raise ConflictError(
            "FINANCIAL_RECORD_REPLACED", "Este registro fue reemplazado y ya no se puede confirmar."
        )
    if state != "BORRADOR":
        raise ConflictError("FINANCIAL_DRAFT_STATE_INVALID", "El borrador no se puede confirmar.")
    current_month = datetime.now(ECUADOR_TIMEZONE).date().replace(day=1)
    if current["periodo"] >= current_month:
        raise UnprocessableError(
            "FINANCIAL_PERIOD_NOT_CLOSED",
            "El mes todavía está abierto en Ecuador. Guarda el borrador y confirma el cierre "
            "cuando termine el mes.",
            field_errors={"periodo": ["not_closed"]},
        )

    values = await _record_values(session, record_id)
    concepts = await _input_concepts(session, current["cluster_id_snapshot"])
    missing_required = [
        code for code, concept in concepts.items() if concept["obligatorio"] and code not in values
    ]
    if missing_required:
        raise UnprocessableError(
            "FINANCIAL_REQUIRED_INPUT_MISSING",
            "Completa los rubros obligatorios antes de confirmar este cierre.",
            field_errors={code: ["required"] for code in missing_required},
        )

    if not current["sin_actividad"]:
        # A sector without inventories never sees that field, so it cannot be required.
        missing_close_inputs = sorted(
            (FINANCIAL_CLOSE_REQUIRED_CODES & concepts.keys()) - values.keys()
        )
        if missing_close_inputs:
            labels = [
                str(concepts[code]["nombre"])
                if code in concepts
                else code.replace("_", " ").lower()
                for code in missing_close_inputs
            ]
            raise UnprocessableError(
                "FINANCIAL_CLOSE_INPUTS_INCOMPLETE",
                "Completa estos rubros para confirmar el cierre: "
                f"{', '.join(labels)}. Si alguno no aplica, registra USD 0.00.",
                field_errors={code: ["required"] for code in missing_close_inputs},
            )
        has_activity = any(
            code in values and Decimal(values[code]) != 0 for code in NO_ACTIVITY_MOVEMENT_CODES
        )
        if not has_activity:
            raise UnprocessableError(
                "FINANCIAL_NO_ACTIVITY_DECLARATION_REQUIRED",
                "Todos los movimientos están en cero. Si este mes no hubo actividad, marca esa "
                "opción y confirma los saldos; si sí hubo, registra el movimiento correspondiente.",
                field_errors={"sin_actividad": ["required"]},
            )

    if current["sin_actividad"]:
        missing_balance = sorted((NO_ACTIVITY_BALANCE_CODES & concepts.keys()) - values.keys())
        if missing_balance:
            raise UnprocessableError(
                "FINANCIAL_NO_ACTIVITY_BALANCE_INCOMPLETE",
                "Para declarar un mes sin actividad, completa todos los saldos del balance, "
                "también los que sean USD 0.00.",
                field_errors={code: ["required"] for code in missing_balance},
            )
        missing_movements = sorted((NO_ACTIVITY_MOVEMENT_CODES & concepts.keys()) - values.keys())
        if missing_movements:
            raise UnprocessableError(
                "FINANCIAL_NO_ACTIVITY_MOVEMENTS_INCOMPLETE",
                "Registra en 0 los ingresos, costos, gastos, compras, inversiones, ventas y flujos "
                "para confirmar que no hubo actividad durante el mes.",
                field_errors={code: ["required"] for code in missing_movements},
            )
        nonzero_movements = sorted(
            code
            for code in NO_ACTIVITY_MOVEMENT_CODES & concepts.keys()
            if Decimal(values[code]) != 0
        )
        if nonzero_movements:
            raise UnprocessableError(
                "FINANCIAL_NO_ACTIVITY_HAS_MOVEMENTS",
                "No puedes declarar este mes sin actividad: un ingreso, costo, gasto, compra, "
                "inversión, venta o flujo tiene un valor distinto de cero.",
                field_errors={code: ["must_be_zero"] for code in nonzero_movements},
            )
    discrepancy = current["descuadre_balance"]
    if not isinstance(discrepancy, Decimal):
        discrepancy = Decimal(str(discrepancy))
    if not current["balance_cuadrado"] or abs(discrepancy) > BALANCE_TOLERANCE_USD:
        raise UnprocessableError(
            "FINANCIAL_BALANCE_NOT_SQUARED",
            "El balance supera la tolerancia permitida de USD 1.00.",
            field_errors={"balance": ["out_of_tolerance"]},
        )
    await session.execute(
        text(
            "UPDATE public.registro_financiero SET estado='VIGENTE',cierre_completo=true "
            "WHERE registro_financiero_id=:record_id AND empresa_id=:company_id "
            "AND estado='BORRADOR'"
        ),
        {"record_id": record_id, "company_id": company_id},
    )
    confirmed = (
        (
            await session.execute(
                text(
                    "SELECT record.registro_financiero_id,record.empresa_id,record.periodo,"
                    "record.version,record.estado,record.sin_actividad,record.cierre_completo,"
                    "record.utilidad_neta,"
                    "record.descuadre_balance,"
                    "record.balance_cuadrado,record.observaciones,record.revision_borrador,"
                    "cluster.codigo AS cluster "
                    "FROM public.registro_financiero record "
                    "JOIN public.cluster_industria cluster "
                    "ON cluster.cluster_id=record.cluster_id_snapshot "
                    "WHERE record.registro_financiero_id=:record_id "
                    "AND record.empresa_id=:company_id"
                ),
                {"record_id": record_id, "company_id": company_id},
            )
        )
        .mappings()
        .one()
    )
    indicators = await calculate_and_persist_indicators(
        session, record_id, current["cluster_id_snapshot"]
    )
    return {**await _draft_response(session, confirmed), "indicadores": indicators}
