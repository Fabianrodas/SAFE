"""Database-backed financial configuration use cases for administrators."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any, Literal
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.admin.financial_catalog_schemas import (
    AdminFinancialBenchmarkWrite,
    AdminFinancialClusterConceptWrite,
    AdminFinancialClusterIndicatorWrite,
    AdminFinancialConceptWrite,
    AdminFinancialIndicatorWrite,
    AdminFinancialMagnitudeWrite,
)
from app.modules.finance.indicators import (
    FINANCIAL_INPUT_CODES,
    FormulaSyntaxError,
    _select_applicable_magnitudes,
    compile_financial_formula,
)

type FinancialCollection = Literal[
    "concepts",
    "cluster-concepts",
    "magnitudes",
    "indicators",
    "cluster-indicators",
    "benchmarks",
]
type FinancialWrite = (
    AdminFinancialConceptWrite
    | AdminFinancialClusterConceptWrite
    | AdminFinancialMagnitudeWrite
    | AdminFinancialIndicatorWrite
    | AdminFinancialClusterIndicatorWrite
    | AdminFinancialBenchmarkWrite
)


@dataclass(frozen=True)
class _EntitySpec:
    table: str
    id_column: str
    fields: tuple[str, ...]
    has_actor_columns: bool = True
    json_fields: frozenset[str] = frozenset()
    formula_field: str | None = None
    code_immutable: bool = False


_SPECS: dict[FinancialCollection, _EntitySpec] = {
    "concepts": _EntitySpec(
        "concepto_financiero",
        "concepto_financiero_id",
        (
            "codigo",
            "nombre",
            "bloque",
            "descripcion",
            "tipo_dato",
            "unidad",
            "es_universal",
            "obligatorio",
            "regla_validacion",
            "orden_visualizacion",
            "activo",
        ),
        json_fields=frozenset({"regla_validacion"}),
        code_immutable=True,
    ),
    "cluster-concepts": _EntitySpec(
        "cluster_concepto_financiero",
        "cluster_concepto_id",
        ("cluster_id", "concepto_financiero_id", "obligatorio"),
        has_actor_columns=False,
    ),
    "magnitudes": _EntitySpec(
        "magnitud_derivada",
        "magnitud_derivada_id",
        ("cluster_id", "codigo", "nombre", "expresion", "version", "descripcion", "activo"),
        formula_field="expresion",
        code_immutable=True,
    ),
    "indicators": _EntitySpec(
        "indicador",
        "indicador_id",
        (
            "codigo",
            "factor",
            "nombre",
            "descripcion",
            "formula",
            "interpretacion",
            "unidad",
            "fuente",
            "fase",
            "version_formula",
            "peso_salud_financiera",
            "umbral_bueno",
            "umbral_regular",
            "mejor_si_mayor",
            "activo",
        ),
        formula_field="formula",
        code_immutable=True,
    ),
    "cluster-indicators": _EntitySpec(
        "cluster_indicador",
        "cluster_indicador_id",
        ("cluster_id", "indicador_id", "es_principal", "activo"),
        has_actor_columns=False,
    ),
    "benchmarks": _EntitySpec(
        "benchmark_indicador",
        "benchmark_id",
        (
            "indicador_id",
            "cluster_id",
            "banda_tamano",
            "periodo_referencia",
            "fuente",
            "cantidad_muestra",
            "percentil_10",
            "percentil_25",
            "percentil_50",
            "percentil_75",
            "percentil_90",
            "vigente_desde",
            "vigente_hasta",
            "activo",
        ),
    ),
}

_COLLECTION_KEYS: dict[FinancialCollection, str] = {
    "concepts": "concepts",
    "cluster-concepts": "cluster_concepts",
    "magnitudes": "magnitudes",
    "indicators": "indicators",
    "cluster-indicators": "cluster_indicators",
    "benchmarks": "benchmarks",
}
_AUDIT_TABLES = tuple(spec.table for spec in _SPECS.values())
_EXPECTED_WRITE_TYPES: dict[FinancialCollection, type[FinancialWrite]] = {
    "concepts": AdminFinancialConceptWrite,
    "cluster-concepts": AdminFinancialClusterConceptWrite,
    "magnitudes": AdminFinancialMagnitudeWrite,
    "indicators": AdminFinancialIndicatorWrite,
    "cluster-indicators": AdminFinancialClusterIndicatorWrite,
    "benchmarks": AdminFinancialBenchmarkWrite,
}


def _json_value(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    return value


def _row_values(row: Any, id_column: str) -> dict[str, Any]:
    values = {key: _json_value(value) for key, value in dict(row).items() if key != id_column}
    values["id"] = str(row[id_column])
    return values


def _audit_values(values: dict[str, Any]) -> dict[str, Any]:
    return {key: _json_value(value) for key, value in values.items()}


async def list_admin_financial_catalog(session: AsyncSession) -> dict[str, Any]:
    queries: dict[FinancialCollection, str] = {
        "concepts": (
            "SELECT * FROM public.concepto_financiero "
            "ORDER BY orden_visualizacion,codigo LIMIT 5000"
        ),
        "cluster-concepts": (
            "SELECT * FROM public.cluster_concepto_financiero "
            "ORDER BY cluster_id,concepto_financiero_id LIMIT 5000"
        ),
        "magnitudes": (
            "SELECT * FROM public.magnitud_derivada "
            "ORDER BY codigo,cluster_id NULLS FIRST,version LIMIT 5000"
        ),
        "indicators": "SELECT * FROM public.indicador ORDER BY factor,codigo LIMIT 5000",
        "cluster-indicators": (
            "SELECT * FROM public.cluster_indicador ORDER BY cluster_id,indicador_id LIMIT 5000"
        ),
        "benchmarks": (
            "SELECT * FROM public.benchmark_indicador "
            "ORDER BY periodo_referencia DESC,indicador_id,cluster_id,banda_tamano LIMIT 5000"
        ),
    }
    catalog: dict[str, Any] = {}
    for collection, query in queries.items():
        spec = _SPECS[collection]
        rows = (await session.execute(text(query))).mappings().all()
        catalog[_COLLECTION_KEYS[collection]] = [_row_values(row, spec.id_column) for row in rows]

    clusters = (
        (
            await session.execute(
                text(
                    "SELECT cluster_id,nombre,codigo,descripcion,activo "
                    "FROM public.cluster_industria ORDER BY nombre,codigo"
                )
            )
        )
        .mappings()
        .all()
    )
    catalog["clusters"] = [_row_values(row, "cluster_id") for row in clusters]

    audits = (
        (
            await session.execute(
                text(
                    "SELECT audit.auditoria_cambio_id,audit.usuario_id,"
                    "actor.correo AS usuario_correo,"
                    "audit.tabla_afectada,audit.registro_id,audit.accion,audit.valores_anteriores,"
                    "audit.valores_nuevos,audit.created_at FROM public.auditoria_cambio AS audit "
                    "LEFT JOIN public.usuario AS actor ON actor.usuario_id=audit.usuario_id "
                    "WHERE audit.tabla_afectada = ANY(CAST(:tables AS varchar[])) "
                    "ORDER BY audit.created_at DESC LIMIT 200"
                ),
                {"tables": list(_AUDIT_TABLES)},
            )
        )
        .mappings()
        .all()
    )
    catalog["audits"] = [
        {
            "id": str(row["auditoria_cambio_id"]),
            "usuario_id": str(row["usuario_id"]) if row["usuario_id"] else None,
            "usuario_correo": row["usuario_correo"],
            "tabla_afectada": row["tabla_afectada"],
            "registro_id": str(row["registro_id"]),
            "accion": row["accion"],
            "valores_anteriores": _json_value(row["valores_anteriores"]),
            "valores_nuevos": _json_value(row["valores_nuevos"]),
            "created_at": _json_value(row["created_at"]),
        }
        for row in audits
    ]
    current_date = await session.scalar(text("SELECT CURRENT_DATE"))
    catalog["current_date"] = current_date.isoformat() if isinstance(current_date, date) else None
    return catalog


async def _formula_symbols(
    session: AsyncSession, cluster_id: UUID | None, *, include_magnitudes: bool = True
) -> set[str]:
    concepts = (
        await session.execute(
            text(
                "SELECT concept.codigo FROM public.concepto_financiero concept "
                "LEFT JOIN public.cluster_concepto_financiero assignment "
                "ON assignment.concepto_financiero_id=concept.concepto_financiero_id "
                "AND assignment.cluster_id=CAST(:cluster_id AS uuid) "
                "WHERE concept.activo AND concept.tipo_dato IN "
                "('NUMERICO','PORCENTAJE','ENTERO') AND "
                "(concept.es_universal OR assignment.cluster_concepto_id IS NOT NULL)"
            ),
            {"cluster_id": cluster_id},
        )
    ).scalars()
    magnitude_codes: set[str] = set()
    if include_magnitudes:
        result = await session.execute(
            text(
                "SELECT codigo FROM public.magnitud_derivada "
                "WHERE activo AND formula_validada "
                "AND (cluster_id IS NULL OR cluster_id=CAST(:cluster_id AS uuid))"
            ),
            {"cluster_id": cluster_id},
        )
        magnitude_codes = {str(code) for code in result.scalars().all()}
    return set(FINANCIAL_INPUT_CODES) | {str(code) for code in concepts} | magnitude_codes


async def _compile_for_publication(
    session: AsyncSession,
    expression: str,
    *,
    target_code: str | None = None,
    cluster_id: UUID | None = None,
) -> None:
    try:
        symbols = compile_financial_formula(expression)
    except FormulaSyntaxError as exc:
        raise UnprocessableError(
            "ADMIN_FINANCIAL_FORMULA_INVALID",
            "La fórmula no cumple la gramática financiera permitida.",
            field_errors={
                "formula": [
                    "Revisa la expresión y usa solo variables conocidas y operadores aritméticos."
                ]
            },
        ) from exc
    if target_code and target_code in symbols:
        symbols = frozenset((*symbols, "__SELF_REFERENCE__"))
    unknown = set(symbols) - await _formula_symbols(session, cluster_id)
    if "__SELF_REFERENCE__" in unknown or unknown:
        raise UnprocessableError(
            "ADMIN_FINANCIAL_FORMULA_INVALID",
            "La fórmula contiene referencias que no se pueden resolver.",
            field_errors={
                "formula": [
                    "Usa variables financieras y magnitudes activas existentes; "
                    "no te refieras a la misma magnitud."
                ]
            },
        )


def _version_parts(version: str) -> tuple[int, ...]:
    parts = [int(part) for part in version.split(".")]
    while len(parts) > 1 and parts[-1] == 0:
        parts.pop()
    return tuple(parts)


def _dependency_graph_is_acyclic(graph: dict[str, set[str]]) -> bool:
    state: dict[str, int] = {}

    def visit(code: str) -> bool:
        if state.get(code) == 1:
            return False
        if state.get(code) == 2:
            return True
        state[code] = 1
        if any(not visit(dependency) for dependency in graph[code]):
            return False
        state[code] = 2
        return True

    return all(visit(code) for code in graph)


async def _validate_magnitude_dependency_graph(
    session: AsyncSession,
    candidate: dict[str, Any],
    *,
    record_id: UUID | None,
) -> None:
    rows = (
        (
            await session.execute(
                text(
                    "SELECT magnitud_derivada_id AS id,codigo,expresion AS expression,version,"
                    "cluster_id "
                    "FROM public.magnitud_derivada WHERE activo AND formula_validada"
                )
            )
        )
        .mappings()
        .all()
    )
    magnitudes = [dict(row) for row in rows if record_id is None or row["id"] != record_id]
    if candidate["activo"]:
        magnitudes.append(
            {
                "id": record_id,
                "codigo": candidate["codigo"],
                "expression": candidate["expresion"],
                "version": candidate["version"],
                "cluster_id": candidate["cluster_id"],
            }
        )

    base_symbols = await _formula_symbols(session, None, include_magnitudes=False)
    scopes = {row["cluster_id"] for row in magnitudes if row["cluster_id"] is not None}
    active_clusters = (
        await session.execute(text("SELECT cluster_id FROM public.cluster_industria WHERE activo"))
    ).scalars()
    scopes.update(active_clusters)
    if not scopes:
        scopes.add(None)

    for scope in scopes:
        definitions = _select_applicable_magnitudes(
            [row for row in magnitudes if row["cluster_id"] is None or row["cluster_id"] == scope],
            scope,
        )
        by_code = {str(row["codigo"]): row for row in definitions}
        if set(by_code) & base_symbols:
            raise UnprocessableError(
                "ADMIN_FINANCIAL_FORMULA_INVALID",
                "La fórmula contiene referencias que no se pueden resolver.",
                field_errors={"codigo": ["El código ya identifica un dato financiero de entrada."]},
            )
        graph: dict[str, set[str]] = {}
        available = await _formula_symbols(session, scope)
        available.update(by_code)
        for code, definition in by_code.items():
            references = set(compile_financial_formula(str(definition["expression"])))
            if references - available:
                raise UnprocessableError(
                    "ADMIN_FINANCIAL_FORMULA_INVALID",
                    "La fórmula contiene referencias que no se pueden resolver para este sector.",
                    field_errors={
                        "formula": ["La fórmula usa un dato no disponible en este sector."]
                    },
                )
            graph[code] = references & set(by_code)

        if not _dependency_graph_is_acyclic(graph):
            raise UnprocessableError(
                "ADMIN_FINANCIAL_FORMULA_INVALID",
                "La fórmula crea una dependencia circular entre magnitudes.",
                field_errors={"formula": ["Cambia una de las fórmulas que forman el ciclo."]},
            )


async def _exists(session: AsyncSession, query: str, values: dict[str, Any]) -> bool:
    return bool(await session.scalar(text(query), values))


async def _validate_references(
    session: AsyncSession, collection: FinancialCollection, values: dict[str, Any]
) -> None:
    checks: list[tuple[str, dict[str, Any], str]] = []
    if collection in ("cluster-concepts", "cluster-indicators", "benchmarks"):
        checks.append(
            (
                "SELECT EXISTS(SELECT 1 FROM public.cluster_industria "
                "WHERE cluster_id=:id AND activo)",
                {"id": values["cluster_id"]},
                "cluster_id",
            )
        )
    if collection == "cluster-concepts":
        checks.append(
            (
                "SELECT EXISTS(SELECT 1 FROM public.concepto_financiero "
                "WHERE concepto_financiero_id=:id AND activo)",
                {"id": values["concepto_financiero_id"]},
                "concepto_financiero_id",
            )
        )
    if collection == "magnitudes" and values["cluster_id"] is not None:
        checks.append(
            (
                "SELECT EXISTS(SELECT 1 FROM public.cluster_industria "
                "WHERE cluster_id=:id AND activo)",
                {"id": values["cluster_id"]},
                "cluster_id",
            )
        )
    if collection == "cluster-indicators":
        checks.append(
            (
                "SELECT EXISTS(SELECT 1 FROM public.indicador "
                "WHERE indicador_id=:id AND formula_validada)",
                {"id": values["indicador_id"]},
                "indicador_id",
            )
        )
    if collection == "benchmarks":
        checks.append(
            (
                "SELECT EXISTS(SELECT 1 FROM public.indicador "
                "WHERE indicador_id=:id AND activo AND formula_validada)",
                {"id": values["indicador_id"]},
                "indicador_id",
            )
        )

    for query, parameters, field in checks:
        if not await _exists(session, query, parameters):
            raise UnprocessableError(
                "ADMIN_FINANCIAL_REFERENCE_INVALID",
                "Una referencia financiera no existe o no está activa.",
                field_errors={field: ["Selecciona una referencia activa del catálogo."]},
            )


def _validate_concept_storage_type(collection: FinancialCollection, values: dict[str, Any]) -> None:
    if collection != "concepts":
        return
    if values["codigo"] in FINANCIAL_INPUT_CODES and values["tipo_dato"] != "NUMERICO":
        raise UnprocessableError(
            "ADMIN_FINANCIAL_CONCEPT_TYPE_INCOMPATIBLE",
            "Este rubro alimenta los cálculos contables y debe conservar el tipo numérico en USD.",
            field_errors={"tipo_dato": ["incompatible_with_financial_calculations"]},
        )


async def _validate_formula_references(
    session: AsyncSession,
    collection: FinancialCollection,
    values: dict[str, Any],
    *,
    record_id: UUID | None = None,
) -> None:
    spec = _SPECS[collection]
    if spec.formula_field is None:
        return
    target_code = str(values["codigo"]) if collection == "magnitudes" else None
    cluster_id = values.get("cluster_id") if collection == "magnitudes" else None
    await _compile_for_publication(
        session,
        str(values[spec.formula_field]),
        target_code=target_code,
        cluster_id=cluster_id,
    )
    values["formula_validada"] = True
    if collection == "magnitudes":
        await _validate_magnitude_dependency_graph(session, values, record_id=record_id)


async def _ensure_formula_dependencies_survive(
    session: AsyncSession,
    collection: FinancialCollection,
    previous: dict[str, Any],
    next_values: dict[str, Any],
) -> None:
    if collection == "concepts":
        must_remain_numeric = next_values["tipo_dato"] != "TEXTO"
        if next_values["activo"] and must_remain_numeric:
            return
        code = str(previous["codigo"])
    elif collection == "magnitudes":
        if next_values["activo"]:
            return
        code = str(previous["codigo"])
    else:
        return

    formula_rows = (
        await session.execute(
            text(
                "SELECT formula AS expression FROM public.indicador "
                "WHERE activo AND formula_validada UNION ALL "
                "SELECT expresion AS expression FROM public.magnitud_derivada "
                "WHERE activo AND formula_validada AND magnitud_derivada_id<>:id"
            ),
            {"id": previous.get("id", UUID(int=0))},
        )
    ).mappings()
    # The indicator branch has no matching magnitude ID; the parameter remains
    # bound safely for the UNION's second branch.
    for row in formula_rows:
        try:
            if code in compile_financial_formula(str(row["expression"])):
                raise ConflictError(
                    "ADMIN_FINANCIAL_FORMULA_DEPENDENCY",
                    "No se puede desactivar una variable usada por una fórmula activa.",
                )
        except FormulaSyntaxError as exc:
            raise ConflictError(
                "ADMIN_FINANCIAL_FORMULA_DEPENDENCY",
                "Una fÃ³rmula activa requiere revisiÃ³n antes de desactivar una variable.",
            ) from exc


def _serialized_snapshot(values: dict[str, Any]) -> dict[str, Any]:
    return {key: _json_value(value) for key, value in values.items()}


def _parameters(values: dict[str, Any], spec: _EntitySpec) -> dict[str, Any]:
    params = dict(values)
    for key in spec.json_fields:
        params[key] = json.dumps(params[key], allow_nan=False, separators=(",", ":"))
    return params


def _sql_value(field: str) -> str:
    if field == "regla_validacion":
        return "CAST(:regla_validacion AS jsonb)"
    return f":{field}"


def _ensure_payload_type(collection: FinancialCollection, payload: FinancialWrite) -> None:
    expected_type = _EXPECTED_WRITE_TYPES[collection]
    if not isinstance(payload, expected_type):
        raise TypeError(f"Invalid schema for financial catalog collection: {collection}")


async def create_admin_financial_record(
    session: AsyncSession,
    collection: FinancialCollection,
    payload: FinancialWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    _ensure_payload_type(collection, payload)
    spec = _SPECS[collection]
    values = payload.model_dump(mode="python")
    _validate_concept_storage_type(collection, values)
    await _validate_references(session, collection, values)
    await _validate_formula_references(session, collection, values)
    record_id = uuid4()
    fields = list(values)
    columns = [spec.id_column, *fields]
    placeholders = [":id", *(_sql_value(field) for field in fields)]
    params = _parameters(values, spec)
    params["id"] = record_id
    if spec.has_actor_columns:
        columns.extend(("created_by", "updated_by"))
        placeholders.extend((":actor", ":actor"))
        params["actor"] = actor_id
    sql = (
        f"INSERT INTO public.{spec.table} ({','.join(columns)}) "  # noqa: S608 - _SPECS allowlist.
        f"VALUES ({','.join(placeholders)}) RETURNING *"
    )
    try:
        row = (await session.execute(text(sql), params)).mappings().one()
    except IntegrityError as exc:
        raise ConflictError(
            "ADMIN_FINANCIAL_CATALOG_CONFLICT",
            "El registro ya existe o entra en conflicto con el catálogo financiero.",
        ) from exc
    await record_change(
        session,
        table=spec.table,
        record_id=record_id,
        action="INSERT",
        after=_serialized_snapshot(values),
        actor_id=actor_id,
    )
    return _row_values(row, spec.id_column)


async def update_admin_financial_record(
    session: AsyncSession,
    collection: FinancialCollection,
    record_id: UUID,
    payload: FinancialWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    _ensure_payload_type(collection, payload)
    spec = _SPECS[collection]
    row = (
        (
            await session.execute(
                text(
                    f"SELECT * FROM public.{spec.table} "  # noqa: S608 - _SPECS allowlist.
                    f"WHERE {spec.id_column}=:id FOR UPDATE"
                ),
                {"id": record_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "ADMIN_FINANCIAL_RECORD_NOT_FOUND", "No encontramos el registro financiero."
        )
    values = payload.model_dump(mode="python")
    previous = {field: row[field] for field in spec.fields}
    previous["id"] = record_id
    if spec.formula_field:
        previous["formula_validada"] = row["formula_validada"]
    if spec.code_immutable and values.get("codigo") != row["codigo"]:
        raise ConflictError(
            "ADMIN_FINANCIAL_CODE_IMMUTABLE",
            "El código identifica registros y fórmulas existentes; "
            "crea otro código para cambiarlo.",
        )
    _validate_concept_storage_type(collection, values)
    await _validate_references(session, collection, values)
    version_field = {"magnitudes": "version", "indicators": "version_formula"}.get(collection)
    formula_field = spec.formula_field
    definition_changed = formula_field is not None and previous.get(formula_field) != values.get(
        formula_field
    )
    if collection == "indicators" and previous.get("unidad") != values.get("unidad"):
        definition_changed = True
    if definition_changed and version_field is not None:
        try:
            version_increased = _version_parts(str(values[version_field])) > _version_parts(
                str(previous[version_field])
            )
        except ValueError:
            version_increased = False
        if not version_increased:
            raise ConflictError(
                "ADMIN_FINANCIAL_VERSION_REQUIRED",
                "Aumenta la versión para registrar un cambio de fórmula o unidad.",
            )
    await _validate_formula_references(session, collection, values, record_id=record_id)
    await _ensure_formula_dependencies_survive(session, collection, previous, values)
    after_values = dict(values)
    if spec.formula_field:
        after_values["formula_validada"] = True
        values.pop("formula_validada", None)
    params = _parameters(values, spec)
    assignments = [f"{field}={_sql_value(field)}" for field in spec.fields]
    if spec.formula_field:
        assignments.append("formula_validada=true")
    if spec.has_actor_columns:
        assignments.extend(("updated_by=:actor", "updated_at=now()"))
        params["actor"] = actor_id
    params["id"] = record_id
    sql = (
        f"UPDATE public.{spec.table} SET {','.join(assignments)} "  # noqa: S608 - _SPECS allowlist.
        f"WHERE {spec.id_column}=:id RETURNING *"
    )
    try:
        updated = (await session.execute(text(sql), params)).mappings().one()
    except IntegrityError as exc:
        raise ConflictError(
            "ADMIN_FINANCIAL_CATALOG_CONFLICT",
            "El registro entra en conflicto con otra configuración del catálogo financiero.",
        ) from exc
    await record_change(
        session,
        table=spec.table,
        record_id=record_id,
        action="UPDATE",
        before=_serialized_snapshot(previous),
        after=_serialized_snapshot(after_values),
        actor_id=actor_id,
    )
    return _row_values(updated, spec.id_column)
