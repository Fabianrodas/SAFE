"""Bounded, owner-scoped JSON exports for company financial data."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError, PayloadTooLargeError
from app.modules.finance.diagnostics import get_company_diagnostic
from app.modules.finance.drafts import (
    financial_records_payload,
    list_company_financial_indicator_history,
)
from app.modules.simulations.execution import _require_company_and_simulator

ExportKind = Literal["financial", "diagnostic", "simulation"]
MAX_EXPORT_RECORDS = 250
MAX_EXPORT_CHILD_ROWS = 10_000
MAX_EXPORT_BYTES = 4 * 1024 * 1024

_FINANCIAL_RECORDS = text(
    "SELECT record.registro_financiero_id,record.empresa_id,record.periodo,"
    "record.version,record.estado,record.sin_actividad,record.cierre_completo,"
    "record.utilidad_neta,record.descuadre_balance,"
    "record.balance_cuadrado,record.observaciones,record.revision_borrador,"
    "cluster.codigo AS cluster "
    "FROM public.registro_financiero record JOIN public.cluster_industria cluster "
    "ON cluster.cluster_id=record.cluster_id_snapshot "
    "WHERE record.empresa_id=:company_id "
    "ORDER BY record.periodo DESC,record.version DESC LIMIT :limit"
)
_SIMULATIONS = text(
    "SELECT simulacion_id,empresa_id,escenario_id,escenario_codigo_snapshot AS codigo,"
    "escenario_nombre_snapshot AS nombre,escenario_categoria_snapshot::text AS categoria,"
    "created_at,completed_at,parametros_snapshot,detalle_mensual_snapshot,"
    "periodo_base_snapshot,version_base_snapshot "
    "FROM public.simulacion WHERE empresa_id=:company_id "
    "ORDER BY created_at DESC,simulacion_id DESC LIMIT :limit"
)
_SIMULATION_INPUT_COUNT = text(
    "SELECT count(*) FROM public.entrada_simulacion WHERE simulacion_id=ANY(:ids)"
)
_SIMULATION_RESULT_COUNT = text(
    "SELECT count(*) FROM public.resultado_simulacion WHERE simulacion_id=ANY(:ids)"
)
_SIMULATION_INPUTS = text(
    "SELECT simulacion_id,entrada_simulacion_id AS id,variable_codigo_snapshot AS codigo,"
    "variable_nombre_snapshot AS nombre,variable_tipo_dato_snapshot::text AS tipo_dato,"
    "unidad_snapshot AS unidad,valor_numerico AS value,valor_minimo_snapshot AS valor_minimo,"
    "valor_maximo_snapshot AS valor_maximo,obligatoria_snapshot AS obligatoria "
    "FROM public.entrada_simulacion WHERE simulacion_id=ANY(:ids) "
    "ORDER BY simulacion_id,variable_codigo_snapshot,entrada_simulacion_id"
)
_SIMULATION_RESULTS = text(
    "SELECT simulacion_id,resultado_simulacion_id AS id,codigo_snapshot AS codigo,"
    "nombre_snapshot AS nombre,tipo_resultado_snapshot::text AS tipo_resultado,"
    "unidad_snapshot AS unidad,valor_numerico AS value,formula_sha256,"
    "formula_validada_snapshot AS formula_validada,"
    "version_formula_snapshot AS version_formula,nivel_riesgo::text AS nivel_riesgo,"
    "explicacion,recomendacion FROM public.resultado_simulacion "
    "WHERE simulacion_id=ANY(:ids) "
    "ORDER BY simulacion_id,codigo_snapshot,resultado_simulacion_id"
)


async def _require_company_export_access(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> None:
    row = (
        (
            await session.execute(
                text(
                    "SELECT role.codigo AS role FROM public.usuario account "
                    "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
                    "JOIN public.empresa company ON company.usuario_id=account.usuario_id "
                    "AND company.empresa_id=:company_id AND company.estado='ACTIVA' "
                    "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
                    "AND account.deleted_at IS NULL"
                ),
                {"user_id": user_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("COMPANY_EXPORT_NOT_FOUND", "No encontramos los datos de esta empresa.")
    if row["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_EXPORT_FORBIDDEN", "Solo una cuenta Empresa puede exportar estos datos."
        )


def _export_json_default(value: object) -> str:
    if isinstance(value, Decimal):
        return format(value, "f")
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def encode_export_payload(payload: dict[str, object]) -> bytes:
    content = json.dumps(
        payload,
        ensure_ascii=False,
        separators=(",", ":"),
        default=_export_json_default,
    ).encode("utf-8")
    if len(content) > MAX_EXPORT_BYTES:
        raise PayloadTooLargeError(
            "EXPORT_RESOURCE_LIMIT",
            "La exportación supera el tamaño máximo permitido. "
            "Reduce el historial e intenta nuevamente.",
        )
    return content


async def _financial_data(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> list[dict[str, object]]:
    rows = (
        (
            await session.execute(
                _FINANCIAL_RECORDS,
                {"company_id": company_id, "limit": MAX_EXPORT_RECORDS + 1},
            )
        )
        .mappings()
        .all()
    )
    if len(rows) > MAX_EXPORT_RECORDS:
        raise PayloadTooLargeError(
            "EXPORT_RESOURCE_LIMIT",
            "La empresa supera el máximo de registros por exportación.",
        )

    records = await financial_records_payload(session, rows)
    indicator_history = await list_company_financial_indicator_history(
        session, user_id, company_id, MAX_EXPORT_RECORDS
    )
    by_id = {str(record["id"]): record for record in records}
    for history in indicator_history:
        record = by_id.get(str(history["id"]))
        if record is not None:
            record["indicadores"] = history["indicadores"]
    for record in records:
        record.setdefault("indicadores", [])
    return records


async def _simulation_data(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> list[dict[str, object]]:
    await _require_company_and_simulator(session, user_id, company_id)
    run_rows = (
        (
            await session.execute(
                _SIMULATIONS,
                {"company_id": company_id, "limit": MAX_EXPORT_RECORDS + 1},
            )
        )
        .mappings()
        .all()
    )
    if len(run_rows) > MAX_EXPORT_RECORDS:
        raise PayloadTooLargeError(
            "EXPORT_RESOURCE_LIMIT",
            "La empresa supera el máximo de simulaciones por exportación.",
        )
    if not run_rows:
        return []

    simulation_ids = [row["simulacion_id"] for row in run_rows]
    params = {"ids": simulation_ids}
    input_count = await session.scalar(_SIMULATION_INPUT_COUNT, params)
    result_count = await session.scalar(_SIMULATION_RESULT_COUNT, params)
    if (input_count or 0) > MAX_EXPORT_CHILD_ROWS or (result_count or 0) > MAX_EXPORT_CHILD_ROWS:
        raise PayloadTooLargeError(
            "EXPORT_RESOURCE_LIMIT", "El historial de simulaciones supera el límite de detalle."
        )

    grouped: dict[UUID, dict[str, object]] = {}
    for row in run_rows:
        grouped[row["simulacion_id"]] = {
            "id": str(row["simulacion_id"]),
            "empresa_id": str(row["empresa_id"]),
            "escenario_id": str(row["escenario_id"]),
            "codigo_escenario": row["codigo"],
            "nombre_escenario": row["nombre"],
            "categoria_escenario": row["categoria"],
            "created_at": row["created_at"].isoformat(),
            "completed_at": row["completed_at"].isoformat(),
            "parametros_sistema": row["parametros_snapshot"],
            "detalle_mensual": row["detalle_mensual_snapshot"],
            "base_financiera": (
                {
                    "periodo": row["periodo_base_snapshot"].isoformat(),
                    "version": row["version_base_snapshot"],
                }
                if row["periodo_base_snapshot"] is not None
                else None
            ),
            "inputs": [],
            "results": [],
            "baseline_comparison_status": "NOT_CONFIGURED",
            "baseline_comparison": None,
            "disclaimer": (
                "Cálculo orientativo basado en las fórmulas revisadas del escenario; "
                "no constituye asesoría profesional."
            ),
        }

    input_rows = (await session.execute(_SIMULATION_INPUTS, params)).mappings()
    for row in input_rows:
        item = grouped[row["simulacion_id"]]["inputs"]
        if isinstance(item, list):
            item.append(
                {
                    "id": str(row["id"]),
                    "codigo": row["codigo"],
                    "nombre": row["nombre"],
                    "tipo_dato": row["tipo_dato"],
                    "unidad": row["unidad"],
                    "value": format(row["value"], "f"),
                    "valor_minimo": (
                        format(row["valor_minimo"], "f")
                        if row["valor_minimo"] is not None
                        else None
                    ),
                    "valor_maximo": (
                        format(row["valor_maximo"], "f")
                        if row["valor_maximo"] is not None
                        else None
                    ),
                    "obligatoria": row["obligatoria"],
                }
            )

    result_rows = (await session.execute(_SIMULATION_RESULTS, params)).mappings()
    for row in result_rows:
        item = grouped[row["simulacion_id"]]["results"]
        if isinstance(item, list):
            item.append(
                {
                    "id": str(row["id"]),
                    "codigo": row["codigo"],
                    "nombre": row["nombre"],
                    "tipo_resultado": row["tipo_resultado"],
                    "unidad": row["unidad"],
                    "value": format(row["value"], "f"),
                    "formula_sha256": row["formula_sha256"],
                    "formula_validada": row["formula_validada"],
                    "version_formula": row["version_formula"],
                    "nivel_riesgo": row["nivel_riesgo"],
                    "explicacion": row["explicacion"],
                    "recomendacion": row["recomendacion"],
                }
            )
    return list(grouped.values())


async def build_company_export(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    kind: ExportKind,
) -> bytes:
    await _require_company_export_access(session, user_id, company_id)
    match kind:
        case "financial":
            data: object = await _financial_data(session, user_id, company_id)
        case "diagnostic":
            diagnostic = await get_company_diagnostic(session, user_id, company_id)
            data = diagnostic.model_dump(mode="json")
        case "simulation":
            data = await _simulation_data(session, user_id, company_id)
    return encode_export_payload(
        {
            "schema_version": 1,
            "kind": kind,
            "generated_at": datetime.now(UTC).isoformat(),
            "company_id": str(company_id),
            "data": data,
        }
    )
