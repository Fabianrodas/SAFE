"""Company-scoped obligation catalog and effective applicability read model."""

from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError
from app.modules.obligations.rules import (
    Applicability,
    effective_parameter,
    evaluate_rule,
    referenced_parameter_codes,
)

_COMPANY_CONTEXT = text(
    "SELECT account_role.codigo AS role, company.empresa_id, company.ruc,"
    " company.provincia,company.ciudad,taxpayer.codigo AS tipo_contribuyente_codigo,"
    " taxpayer.periodicidad_iva::text AS periodicidad_iva,"
    " taxpayer.contribuyente_especial,taxpayer.gran_contribuyente,"
    " company.tipo_contribuyente_id, company.estructura_societaria_id,"
    " company.actividad_economica_id, company.cluster_id,"
    " company.tamano_empresa::text AS tamano_empresa, company.lleva_contabilidad,"
    " company.declara_impuestos,company.agente_retencion FROM public.usuario account"
    " JOIN public.rol account_role ON account_role.rol_id=account.rol_id AND account_role.activo"
    " JOIN public.empresa company ON company.usuario_id=account.usuario_id"
    " AND company.empresa_id=:company_id AND company.estado='ACTIVA'"
    " JOIN public.tipo_contribuyente taxpayer"
    " ON taxpayer.tipo_contribuyente_id=company.tipo_contribuyente_id"
    " WHERE account.usuario_id=:user_id AND account.estado='ACTIVO'"
    " AND account.deleted_at IS NULL"
)

_CATALOG_AND_RULES = text(
    "SELECT obligation.obligacion_id,obligation.codigo,obligation.nombre,"
    " obligation.descripcion,obligation.categoria::text AS categoria,obligation.institucion,"
    " obligation.periodicidad::text AS periodicidad,obligation.usa_noveno_digito,"
    " obligation.permite_monto_estimado,rule.regla_obligacion_id,rule.nombre AS rule_name,"
    " rule.norma_legal_id,norm.nombre AS norma_nombre,norm.url_fuente AS norma_fuente,"
    " norm.estado AS norma_estado,"
    " rule.tipo_contribuyente_id,rule.estructura_societaria_id,rule.actividad_economica_id,"
    " rule.cluster_id,rule.tamano_empresa::text AS tamano_empresa,"
    " rule.requiere_contabilidad,rule.requiere_declaracion_impuestos,"
    " rule.requiere_agente_retencion,rule.estado_publicacion,"
    " rule.noveno_digito_desde,rule.noveno_digito_hasta,rule.formula_fecha,"
    " rule.formula_fecha_validada,rule.formula_monto,rule.formula_monto_validada,"
    " rule.prioridad,rule.vigente_desde,rule.vigente_hasta,rule.activo AS rule_active"
    " FROM public.obligacion obligation LEFT JOIN public.regla_obligacion rule"
    " ON rule.obligacion_id=obligation.obligacion_id"
    " LEFT JOIN public.norma_legal norm ON norm.norma_legal_id=rule.norma_legal_id"
    " WHERE obligation.activo ORDER BY obligation.codigo,rule.prioridad DESC NULLS LAST,"
    " rule.regla_obligacion_id LIMIT 500"
)

_PARAMETERS = text(
    "SELECT parametro_normativo_id,codigo,nombre,tipo_valor,valor,unidad,vigente_desde,"
    "vigente_hasta,activo,fuente"
    " FROM public.parametro_normativo WHERE activo"
    " ORDER BY codigo,vigente_desde DESC NULLS LAST LIMIT 500"
)

_RULE_FIELDS = (
    "tipo_contribuyente_id",
    "estructura_societaria_id",
    "actividad_economica_id",
    "cluster_id",
    "tamano_empresa",
    "requiere_contabilidad",
    "requiere_declaracion_impuestos",
    "requiere_agente_retencion",
    "noveno_digito_desde",
    "noveno_digito_hasta",
    "formula_fecha",
    "formula_fecha_validada",
    "formula_monto",
    "formula_monto_validada",
    "vigente_desde",
    "vigente_hasta",
)


def _rule_evaluation(
    rule_rows: list[dict[str, Any]],
    company: dict[str, Any],
    as_of: date,
    parameter_rows: list[dict[str, Any]],
) -> dict[str, str | None]:
    if not rule_rows:
        return {
            "state": Applicability.UNDETERMINED,
            "reason": "NO_RULE_CONFIGURED",
            "rule_id": None,
        }

    pending = [
        row
        for row in rule_rows
        if row.get("rule_active") is True
        and row.get("estado_publicacion", "PUBLICADA") in {"BORRADOR", "EN_REVISION"}
    ]
    published = [
        row
        for row in rule_rows
        if row.get("estado_publicacion", "PUBLICADA") == "PUBLICADA"
        and row.get("rule_active") is True
    ]
    if not published:
        reason = "RULE_PENDING_REVIEW" if pending else "NO_PUBLISHED_RULE"
        return {"state": Applicability.UNDETERMINED, "reason": reason, "rule_id": None}

    evaluated: list[tuple[int, dict[str, Any], Any]] = []
    for row in [*published, *pending]:
        rule = {key: row[key] for key in _RULE_FIELDS}
        rule["activo"] = row["rule_active"]
        parameters = {
            code: value
            for code in referenced_parameter_codes(rule)
            if (value := effective_parameter(parameter_rows, code, as_of)) is not None
        }
        result = evaluate_rule(rule, company, as_of, parameters=parameters)
        evaluated.append((int(row["prioridad"] or 0), row, result))

    candidates = [item for item in evaluated if item[2].state is not Applicability.DOES_NOT_APPLY]
    if not candidates:
        reason = (
            "OUTSIDE_VALIDITY"
            if evaluated and all(item[2].reason == "OUTSIDE_VALIDITY" for item in evaluated)
            else "NO_MATCHING_RULE"
        )
        return {"state": Applicability.DOES_NOT_APPLY, "reason": reason, "rule_id": None}
    candidates.sort(key=lambda item: item[0], reverse=True)
    highest_priority = candidates[0][0]
    top = [item for item in candidates if item[0] == highest_priority]
    if any(item[1].get("estado_publicacion", "PUBLICADA") != "PUBLICADA" for item in top):
        return {
            "state": Applicability.UNDETERMINED,
            "reason": "RULE_PENDING_REVIEW",
            "rule_id": None,
        }
    if len(top) != 1:
        return {
            "state": Applicability.UNDETERMINED,
            "reason": "AMBIGUOUS_ACTIVE_RULES",
            "rule_id": None,
        }
    _, row, result = top[0]
    return {
        "state": result.state,
        "reason": result.reason,
        "rule_id": str(row["regla_obligacion_id"]),
    }


async def get_company_obligation_applicability(
    session: AsyncSession, user_id: UUID, company_id: UUID, as_of: date
) -> dict[str, Any]:
    """Return the active catalog and a conservative, dated rule result per entry."""
    company_result = await session.execute(
        _COMPANY_CONTEXT, {"user_id": user_id, "company_id": company_id}
    )
    company_row = company_result.mappings().one_or_none()
    if company_row is None:
        raise NotFoundError("OBLIGATION_CATALOG_NOT_FOUND", "No encontramos la empresa solicitada.")
    if company_row["role"] != "EMPRESA":
        raise ForbiddenError(
            "OBLIGATION_CATALOG_FORBIDDEN", "Solo una cuenta Empresa puede consultar obligaciones."
        )
    company = dict(company_row)
    rows = [dict(row) for row in (await session.execute(_CATALOG_AND_RULES)).mappings()]
    parameter_rows = [dict(row) for row in (await session.execute(_PARAMETERS)).mappings()]

    grouped: dict[UUID, list[dict[str, Any]]] = {}
    for row in rows:
        grouped.setdefault(row["obligacion_id"], []).append(row)

    items: list[dict[str, Any]] = []
    for obligation_rows in grouped.values():
        first = obligation_rows[0]
        rule_rows = [row for row in obligation_rows if row["regla_obligacion_id"] is not None]
        items.append(
            {
                "id": str(first["obligacion_id"]),
                "codigo": first["codigo"],
                "nombre": first["nombre"],
                "descripcion": first["descripcion"],
                "categoria": first["categoria"],
                "institucion": first["institucion"],
                "periodicidad": first["periodicidad"],
                "usa_noveno_digito": first["usa_noveno_digito"],
                "permite_monto_estimado": first["permite_monto_estimado"],
                "applicability": _rule_evaluation(rule_rows, company, as_of, parameter_rows),
            }
        )
    return {"empresa_id": str(company_id), "as_of": as_of.isoformat(), "items": items}
