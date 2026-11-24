"""Transactional administration for norms, obligations, rules, and parameters."""

import ast
import math
import re
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any, cast
from urllib.parse import urlparse
from uuid import UUID, uuid4

from sqlalchemy import bindparam, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.admin.normative_schemas import (
    AdminNormativeNormWrite,
    AdminNormativeObligationWrite,
    AdminNormativeParameterWrite,
    AdminNormativeRuleWrite,
)

_PARAMETER_REFERENCE = re.compile(r"\$\{([A-Z][A-Z0-9_]*)\}")
_SAFE_DATE_FUNCTION = "FECHA_SEGUN_NOVENO_DIGITO"
_DATE_FORMULA = re.compile(r"^FECHA_SEGUN_NOVENO_DIGITO\s*\(\s*periodo\s*,\s*noveno_digito\s*\)$")
_FORMULA_NAMES = {"periodo", "noveno_digito"}
_FORMULA_BINARY_OPERATORS = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Mod)
_FORMULA_UNARY_OPERATORS = (ast.UAdd, ast.USub)
_PROFILE_FIELDS = (
    "tipo_contribuyente_id",
    "estructura_societaria_id",
    "actividad_economica_id",
    "cluster_id",
    "tamano_empresa",
    "requiere_contabilidad",
    "requiere_declaracion_impuestos",
)
_PARAMETER_COLUMNS = (
    "norma_legal_id,codigo,nombre,categoria,descripcion,tipo_valor,valor,unidad,fuente,"
    "vigente_desde,vigente_hasta,activo"
)
_RULE_COLUMNS = (
    "obligacion_id,norma_legal_id,nombre,descripcion,tipo_contribuyente_id,"
    "estructura_societaria_id,actividad_economica_id,cluster_id,tamano_empresa,"
    "requiere_contabilidad,requiere_declaracion_impuestos,noveno_digito_desde,"
    "noveno_digito_hasta,formula_fecha,formula_fecha_validada,formula_monto,"
    "formula_monto_validada,prioridad,vigente_desde,vigente_hasta,activo"
)
_RULE_INSERT = text(
    """
    INSERT INTO public.regla_obligacion (
      regla_obligacion_id, obligacion_id, norma_legal_id, nombre, descripcion,
      tipo_contribuyente_id, estructura_societaria_id, actividad_economica_id,
      cluster_id, tamano_empresa, requiere_contabilidad,
      requiere_declaracion_impuestos, noveno_digito_desde, noveno_digito_hasta,
      formula_fecha, formula_fecha_validada, formula_monto, formula_monto_validada,
      prioridad, vigente_desde, vigente_hasta, activo, created_by, updated_by
    ) VALUES (
      :id, :obligacion_id, :norma_legal_id, :nombre, :descripcion,
      :tipo_contribuyente_id, :estructura_societaria_id, :actividad_economica_id,
      :cluster_id, :tamano_empresa, :requiere_contabilidad,
      :requiere_declaracion_impuestos, :noveno_digito_desde, :noveno_digito_hasta,
      :formula_fecha, :formula_fecha_validada, :formula_monto, :formula_monto_validada,
      :prioridad, :vigente_desde, :vigente_hasta, :activo, :actor, :actor
    )
    """
)
_PARAMETER_INSERT = text(
    """
    INSERT INTO public.parametro_normativo (
      parametro_normativo_id, norma_legal_id, codigo, nombre, categoria,
      descripcion, tipo_valor, valor, unidad, fuente, vigente_desde,
      vigente_hasta, activo, created_by, updated_by
    ) VALUES (
      :id, :norm, :code, :name, :category, :description, :kind, :value,
      :unit, :source, :start, :end, :active, :actor, :actor
    )
    """
).bindparams(bindparam("value", type_=JSONB))


def validate_normative_formula(formula: str) -> None:
    """Parse a tiny expression grammar; formulas are stored, never executed."""
    if not formula or len(formula) > 2000:
        raise ValueError("NORMATIVE_FORMULA_INVALID")
    references = _PARAMETER_REFERENCE.findall(formula)
    normalized = _PARAMETER_REFERENCE.sub(lambda match: f"PARAM_{match.group(1)}", formula)
    if "${" in normalized or "}" in normalized:
        raise ValueError("NORMATIVE_FORMULA_INVALID")
    try:
        expression = ast.parse(normalized, mode="eval")
    except (SyntaxError, ValueError, MemoryError) as exc:
        raise ValueError("NORMATIVE_FORMULA_INVALID") from exc
    if sum(1 for _ in ast.walk(expression)) > 100:
        raise ValueError("NORMATIVE_FORMULA_INVALID")

    parameter_names = {f"PARAM_{code}" for code in references}

    def validate(node: ast.AST) -> None:
        if isinstance(node, ast.Expression):
            validate(node.body)
        elif isinstance(node, ast.Constant):
            if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
                raise ValueError("NORMATIVE_FORMULA_INVALID")
            if not math.isfinite(float(node.value)):
                raise ValueError("NORMATIVE_FORMULA_INVALID")
        elif isinstance(node, ast.Name):
            if node.id not in _FORMULA_NAMES | parameter_names:
                raise ValueError("NORMATIVE_FORMULA_INVALID")
        elif isinstance(node, ast.BinOp):
            if not isinstance(node.op, _FORMULA_BINARY_OPERATORS):
                raise ValueError("NORMATIVE_FORMULA_INVALID")
            validate(node.left)
            validate(node.right)
        elif isinstance(node, ast.UnaryOp):
            if not isinstance(node.op, _FORMULA_UNARY_OPERATORS):
                raise ValueError("NORMATIVE_FORMULA_INVALID")
            validate(node.operand)
        elif isinstance(node, ast.Call):
            if (
                not isinstance(node.func, ast.Name)
                or node.func.id != _SAFE_DATE_FUNCTION
                or node.keywords
                or len(node.args) != 2
                or not all(
                    isinstance(argument, ast.Name) and argument.id in {"periodo", "noveno_digito"}
                    for argument in node.args
                )
                or [argument.id for argument in cast(list[ast.Name], node.args)]
                != ["periodo", "noveno_digito"]
            ):
                raise ValueError("NORMATIVE_FORMULA_INVALID")
        else:
            raise ValueError("NORMATIVE_FORMULA_INVALID")

    try:
        validate(expression)
    except (OverflowError, ValueError) as exc:
        raise ValueError("NORMATIVE_FORMULA_INVALID") from exc


def _formula_error(formula: str | None, *, date_formula: bool = False) -> None:
    if formula:
        try:
            if date_formula and not _DATE_FORMULA.fullmatch(formula.strip()):
                raise ValueError("NORMATIVE_FORMULA_INVALID")
            validate_normative_formula(formula)
        except ValueError as exc:
            raise UnprocessableError(
                "ADMIN_NORMATIVE_FORMULA_INVALID",
                "La fórmula contiene sintaxis no admitida. Solo se valida su estructura; "
                "no se ejecuta ni representa revisión legal.",
                field_errors={"formula": ["Revisa la sintaxis de la fórmula."]},
            ) from exc


def _to_json(value: Any) -> Any:
    if isinstance(value, (date,)):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, dict):
        return {str(key): _to_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_json(item) for item in value]
    return value


def _normalize_row(row: Any, id_column: str) -> dict[str, Any]:
    result = dict(row)
    result["id"] = str(result.pop(id_column))
    return {key: _to_json(value) for key, value in result.items()}


def _snapshot(values: dict[str, Any]) -> dict[str, Any]:
    return cast(dict[str, Any], _to_json(values))


def _required_text(value: str | None, field: str, max_length: int) -> str:
    normalized = (value or "").strip()
    if not normalized or len(normalized) > max_length:
        raise UnprocessableError(
            "ADMIN_NORMATIVE_VALUE_INVALID",
            "Completa los campos obligatorios con valores válidos.",
            field_errors={field: ["El campo es obligatorio o excede su longitud permitida."]},
        )
    return normalized


async def list_admin_normative_catalog(session: AsyncSession) -> dict[str, object]:
    current_date = await session.scalar(text("SELECT CURRENT_DATE"))
    norms = (
        (
            await session.execute(
                text("SELECT * FROM public.norma_legal ORDER BY nombre,norma_legal_id")
            )
        )
        .mappings()
        .all()
    )
    obligations = (
        (await session.execute(text("SELECT * FROM public.obligacion ORDER BY codigo")))
        .mappings()
        .all()
    )
    rules = (
        (
            await session.execute(
                text(
                    "SELECT * FROM public.regla_obligacion "
                    "ORDER BY obligacion_id,prioridad DESC,nombre"
                )
            )
        )
        .mappings()
        .all()
    )
    parameters = (
        (
            await session.execute(
                text(
                    "SELECT * FROM public.parametro_normativo "
                    "ORDER BY codigo,vigente_desde DESC NULLS LAST"
                )
            )
        )
        .mappings()
        .all()
    )
    audits = (
        (
            await session.execute(
                text(
                    "SELECT audit.auditoria_cambio_id AS id,audit.usuario_id,"
                    "actor.correo AS usuario_correo,audit.tabla_afectada,audit.registro_id,"
                    "audit.accion,audit.valores_anteriores,audit.valores_nuevos,audit.created_at "
                    "FROM public.auditoria_cambio AS audit "
                    "LEFT JOIN public.usuario AS actor ON actor.usuario_id=audit.usuario_id "
                    "WHERE audit.tabla_afectada IN ('norma_legal','obligacion','regla_obligacion',"
                    "'parametro_normativo') ORDER BY audit.created_at DESC LIMIT 200"
                )
            )
        )
        .mappings()
        .all()
    )
    return {
        "norms": [_normalize_row(row, "norma_legal_id") for row in norms],
        "obligations": [_normalize_row(row, "obligacion_id") for row in obligations],
        "rules": [_normalize_row(row, "regla_obligacion_id") for row in rules],
        "parameters": [_normalize_row(row, "parametro_normativo_id") for row in parameters],
        "audits": [_to_json(dict(row)) for row in audits],
        "formulas_require_expert_review": True,
        "current_date": current_date.isoformat() if isinstance(current_date, date) else None,
    }


async def _future_date(session: AsyncSession, start: date, field: str = "vigente_desde") -> None:
    current_date = await session.scalar(text("SELECT CURRENT_DATE"))
    if not isinstance(current_date, date) or start <= current_date:
        raise UnprocessableError(
            "ADMIN_NORMATIVE_VERSION_NOT_FUTURE",
            "La vigencia de una nueva versión debe comenzar después de la fecha actual "
            "de la base de datos.",
            field_errors={field: ["Selecciona una fecha futura."]},
        )


def _check_validity(start: date, end: date | None) -> None:
    if end is not None and end < start:
        raise UnprocessableError(
            "ADMIN_NORMATIVE_VALIDITY_INVALID",
            "La fecha final no puede preceder a la fecha inicial.",
            field_errors={"vigente_hasta": ["La fecha final es anterior a la inicial."]},
        )


async def create_admin_normative_norm(
    session: AsyncSession, payload: AdminNormativeNormWrite, *, actor_id: UUID
) -> dict[str, Any]:
    nombre = _required_text(payload.nombre, "nombre", 200)
    tipo = _required_text(payload.tipo, "tipo", 60)
    institucion = _required_text(payload.institucion, "institucion", 160)
    if (
        payload.fecha_vigencia is not None
        and payload.fecha_publicacion is not None
        and payload.fecha_vigencia < payload.fecha_publicacion
    ):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_VALIDITY_INVALID",
            "La fecha de vigencia no puede preceder a la publicación.",
            field_errors={"fecha_vigencia": ["Revisa las fechas de la norma."]},
        )
    url = payload.url_fuente.strip() if payload.url_fuente else None
    parsed_url = urlparse(url or "")
    if payload.estado == "VIGENTE" and (
        not payload.fecha_vigencia or parsed_url.scheme != "https" or not parsed_url.netloc
    ):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_SOURCE_REQUIRED",
            "Una norma vigente requiere fecha de vigencia y fuente HTTPS.",
            field_errors={"url_fuente": ["Agrega una fuente HTTPS y su fecha de vigencia."]},
        )
    norm_id = uuid4()
    values = {
        "nombre": nombre,
        "tipo": tipo,
        "institucion": institucion,
        "numero": payload.numero.strip() if payload.numero else None,
        "url_fuente": url,
        "fecha_publicacion": payload.fecha_publicacion,
        "fecha_vigencia": payload.fecha_vigencia,
        "estado": payload.estado,
    }
    await session.execute(
        text(
            "INSERT INTO public.norma_legal "
            "(norma_legal_id,nombre,tipo,institucion,numero,url_fuente,fecha_publicacion,"
            "fecha_vigencia,estado,created_by,updated_by) VALUES "
            "(:id,:nombre,:tipo,:institution,:number,:url,:published,:effective,:state,:actor,:actor)"
        ),
        {
            "id": norm_id,
            "nombre": nombre,
            "tipo": tipo,
            "institution": institucion,
            "number": values["numero"],
            "url": url,
            "published": payload.fecha_publicacion,
            "effective": payload.fecha_vigencia,
            "state": payload.estado,
            "actor": actor_id,
        },
    )
    await record_change(
        session,
        table="norma_legal",
        record_id=norm_id,
        action="INSERT",
        after=_snapshot(values),
        actor_id=actor_id,
    )
    return {"id": str(norm_id), **_snapshot(values)}


async def update_admin_normative_norm(
    session: AsyncSession, norm_id: UUID, payload: AdminNormativeNormWrite, *, actor_id: UUID
) -> dict[str, Any]:
    row = (
        (
            await session.execute(
                text("SELECT * FROM public.norma_legal WHERE norma_legal_id=:id FOR UPDATE"),
                {"id": norm_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("ADMIN_NORMATIVE_NORM_NOT_FOUND", "No encontramos la norma solicitada.")
    before = {
        key: row[key]
        for key in (
            "nombre",
            "tipo",
            "institucion",
            "numero",
            "url_fuente",
            "fecha_publicacion",
            "fecha_vigencia",
            "estado",
        )
    }
    normalized = await create_norm_values(payload)
    await session.execute(
        text(
            "UPDATE public.norma_legal SET nombre=:nombre,tipo=:tipo,institucion=:institution,"
            "numero=:number,url_fuente=:url,fecha_publicacion=:published,fecha_vigencia=:effective,"
            "estado=:state,updated_by=:actor WHERE norma_legal_id=:id"
        ),
        {
            "id": norm_id,
            "nombre": normalized["nombre"],
            "tipo": normalized["tipo"],
            "institution": normalized["institucion"],
            "number": normalized["numero"],
            "url": normalized["url_fuente"],
            "published": normalized["fecha_publicacion"],
            "effective": normalized["fecha_vigencia"],
            "state": normalized["estado"],
            "actor": actor_id,
        },
    )
    await record_change(
        session,
        table="norma_legal",
        record_id=norm_id,
        action="UPDATE",
        before=_snapshot(before),
        after=_snapshot(normalized),
        actor_id=actor_id,
    )
    return {"id": str(norm_id), **_snapshot(normalized)}


async def create_norm_values(payload: AdminNormativeNormWrite) -> dict[str, Any]:
    nombre = _required_text(payload.nombre, "nombre", 200)
    tipo = _required_text(payload.tipo, "tipo", 60)
    institucion = _required_text(payload.institucion, "institucion", 160)
    if (
        payload.fecha_vigencia is not None
        and payload.fecha_publicacion is not None
        and payload.fecha_vigencia < payload.fecha_publicacion
    ):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_VALIDITY_INVALID",
            "La fecha de vigencia no puede preceder a la publicación.",
        )
    url = payload.url_fuente.strip() if payload.url_fuente else None
    parsed_url = urlparse(url or "")
    if payload.estado == "VIGENTE" and (
        not payload.fecha_vigencia or parsed_url.scheme != "https" or not parsed_url.netloc
    ):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_SOURCE_REQUIRED",
            "Una norma vigente requiere fecha de vigencia y fuente HTTPS.",
            field_errors={"url_fuente": ["Agrega una fuente HTTPS y su fecha de vigencia."]},
        )
    return {
        "nombre": nombre,
        "tipo": tipo,
        "institucion": institucion,
        "numero": payload.numero.strip() if payload.numero else None,
        "url_fuente": url,
        "fecha_publicacion": payload.fecha_publicacion,
        "fecha_vigencia": payload.fecha_vigencia,
        "estado": payload.estado,
    }


def _obligation_values(payload: AdminNormativeObligationWrite) -> dict[str, Any]:
    code = payload.codigo.strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9_-]{1,49}", code):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_CODE_INVALID",
            "El código de obligación no es válido.",
            field_errors={"codigo": ["Usa letras mayúsculas, números, guion y guion bajo."]},
        )
    return {
        "codigo": code,
        "nombre": _required_text(payload.nombre, "nombre", 180),
        "descripcion": payload.descripcion.strip() if payload.descripcion else None,
        "categoria": payload.categoria,
        "institucion": payload.institucion.strip() if payload.institucion else None,
        "periodicidad": payload.periodicidad,
        "usa_noveno_digito": payload.usa_noveno_digito,
        "permite_monto_estimado": payload.permite_monto_estimado,
        "activo": payload.activo,
    }


async def create_admin_normative_obligation(
    session: AsyncSession, payload: AdminNormativeObligationWrite, *, actor_id: UUID
) -> dict[str, Any]:
    values = _obligation_values(payload)
    obligation_id = uuid4()
    try:
        await session.execute(
            text(
                "INSERT INTO public.obligacion "
                "(obligacion_id,codigo,nombre,descripcion,categoria,institucion,periodicidad,"
                "usa_noveno_digito,permite_monto_estimado,activo,created_by,updated_by) "
                "VALUES (:id,:code,:name,:description,:category,:institution,:period,"
                ":digit,:amount,:active,:actor,:actor)"
            ),
            {
                "id": obligation_id,
                "code": values["codigo"],
                "name": values["nombre"],
                "description": values["descripcion"],
                "category": values["categoria"],
                "institution": values["institucion"],
                "period": values["periodicidad"],
                "digit": values["usa_noveno_digito"],
                "amount": values["permite_monto_estimado"],
                "active": values["activo"],
                "actor": actor_id,
            },
        )
    except IntegrityError as exc:
        raise ConflictError(
            "ADMIN_NORMATIVE_CODE_EXISTS", "Ya existe una obligación con ese código."
        ) from exc
    await record_change(
        session,
        table="obligacion",
        record_id=obligation_id,
        action="INSERT",
        after=_snapshot(values),
        actor_id=actor_id,
    )
    return {"id": str(obligation_id), **_snapshot(values)}


async def update_admin_normative_obligation(
    session: AsyncSession,
    obligation_id: UUID,
    payload: AdminNormativeObligationWrite,
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    row = (
        (
            await session.execute(
                text("SELECT * FROM public.obligacion WHERE obligacion_id=:id FOR UPDATE"),
                {"id": obligation_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "ADMIN_NORMATIVE_OBLIGATION_NOT_FOUND", "No encontramos la obligación solicitada."
        )
    before = {
        key: row[key]
        for key in (
            "codigo",
            "nombre",
            "descripcion",
            "categoria",
            "institucion",
            "periodicidad",
            "usa_noveno_digito",
            "permite_monto_estimado",
            "activo",
        )
    }
    values = _obligation_values(payload)
    changed_contract = any(before[key] != values[key] for key in before if key != "activo")
    if changed_contract and await session.scalar(
        text("SELECT EXISTS(SELECT 1 FROM public.obligacion_empresa WHERE obligacion_id=:id)"),
        {"id": obligation_id},
    ):
        raise ConflictError(
            "ADMIN_NORMATIVE_OBLIGATION_PROTECTED",
            "No se pueden cambiar los datos de una obligación con instancias generadas.",
        )
    try:
        await session.execute(
            text(
                "UPDATE public.obligacion SET codigo=:code,nombre=:name,descripcion=:description,"
                "categoria=:category,institucion=:institution,periodicidad=:period,"
                "usa_noveno_digito=:digit,permite_monto_estimado=:amount,activo=:active,"
                "updated_by=:actor WHERE obligacion_id=:id"
            ),
            {
                "id": obligation_id,
                "code": values["codigo"],
                "name": values["nombre"],
                "description": values["descripcion"],
                "category": values["categoria"],
                "institution": values["institucion"],
                "period": values["periodicidad"],
                "digit": values["usa_noveno_digito"],
                "amount": values["permite_monto_estimado"],
                "active": values["activo"],
                "actor": actor_id,
            },
        )
    except IntegrityError as exc:
        raise ConflictError(
            "ADMIN_NORMATIVE_CODE_EXISTS", "Ya existe una obligación con ese código."
        ) from exc
    await record_change(
        session,
        table="obligacion",
        record_id=obligation_id,
        action="UPDATE",
        before=_snapshot(before),
        after=_snapshot(values),
        actor_id=actor_id,
    )
    return {"id": str(obligation_id), **_snapshot(values)}


async def _validate_rule_relations(session: AsyncSession, payload: AdminNormativeRuleWrite) -> None:
    references = (
        (
            "norma_legal_id",
            payload.norma_legal_id,
            text("SELECT EXISTS(SELECT 1 FROM public.norma_legal WHERE norma_legal_id=:id)"),
        ),
        (
            "tipo_contribuyente_id",
            payload.tipo_contribuyente_id,
            text(
                "SELECT EXISTS(SELECT 1 FROM public.tipo_contribuyente "
                "WHERE tipo_contribuyente_id=:id)"
            ),
        ),
        (
            "estructura_societaria_id",
            payload.estructura_societaria_id,
            text(
                "SELECT EXISTS(SELECT 1 FROM public.estructura_societaria "
                "WHERE estructura_societaria_id=:id)"
            ),
        ),
        (
            "actividad_economica_id",
            payload.actividad_economica_id,
            text(
                "SELECT EXISTS(SELECT 1 FROM public.actividad_economica "
                "WHERE actividad_economica_id=:id)"
            ),
        ),
        (
            "cluster_id",
            payload.cluster_id,
            text("SELECT EXISTS(SELECT 1 FROM public.cluster_industria WHERE cluster_id=:id)"),
        ),
    )
    for column, record_id, statement in references:
        if record_id is not None and not await session.scalar(statement, {"id": record_id}):
            raise UnprocessableError(
                "ADMIN_NORMATIVE_RELATION_INVALID",
                "Una relación seleccionada ya no está disponible.",
                field_errors={column: ["Selecciona un registro existente."]},
            )
    if not await session.scalar(
        text("SELECT EXISTS(SELECT 1 FROM public.obligacion WHERE obligacion_id=:id)"),
        {"id": payload.obligacion_id},
    ):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_RELATION_INVALID",
            "Selecciona una obligación existente.",
            field_errors={"obligacion_id": ["La obligación no existe."]},
        )


def _rule_values(payload: AdminNormativeRuleWrite) -> dict[str, Any]:
    if (payload.noveno_digito_desde is None) != (payload.noveno_digito_hasta is None) or (
        payload.noveno_digito_desde is not None
        and payload.noveno_digito_hasta is not None
        and payload.noveno_digito_desde > payload.noveno_digito_hasta
    ):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_RULE_INVALID",
            "El rango del noveno dígito no es válido.",
            field_errors={"noveno_digito_desde": ["Completa un rango de 0 a 9 en orden."]},
        )
    _check_validity(payload.vigente_desde, payload.vigente_hasta)
    _formula_error(payload.formula_fecha, date_formula=True)
    _formula_error(payload.formula_monto)
    return {
        "obligacion_id": payload.obligacion_id,
        "norma_legal_id": payload.norma_legal_id,
        "nombre": _required_text(payload.nombre, "nombre", 180),
        "descripcion": payload.descripcion.strip() if payload.descripcion else None,
        **{field: getattr(payload, field) for field in _PROFILE_FIELDS},
        "noveno_digito_desde": payload.noveno_digito_desde,
        "noveno_digito_hasta": payload.noveno_digito_hasta,
        "formula_fecha": payload.formula_fecha.strip() if payload.formula_fecha else None,
        "formula_fecha_validada": False,
        "formula_monto": payload.formula_monto.strip() if payload.formula_monto else None,
        "formula_monto_validada": False,
        "prioridad": payload.prioridad,
        "vigente_desde": payload.vigente_desde,
        "vigente_hasta": payload.vigente_hasta,
        "activo": payload.activo,
    }


def _rule_conditions_overlap(
    left: Any, right: dict[str, Any], start: date, end: date | None
) -> bool:
    if left["prioridad"] != right["prioridad"]:
        return False
    left_start = left["vigente_desde"]
    left_end = left["vigente_hasta"]
    if left_start is not None and end is not None and left_start > end:
        return False
    if start is not None and left_end is not None and start > left_end:
        return False
    for field in _PROFILE_FIELDS:
        if left[field] is not None and right[field] is not None and left[field] != right[field]:
            return False
    left_digit_from = left["noveno_digito_desde"]
    left_digit_to = left["noveno_digito_hasta"]
    right_digit_from = right["noveno_digito_desde"]
    right_digit_to = right["noveno_digito_hasta"]
    return not (
        left_digit_from is not None
        and right_digit_from is not None
        and (left_digit_to < right_digit_from or right_digit_to < left_digit_from)
    )


async def _lock_rule_bucket(session: AsyncSession, obligation_id: UUID) -> None:
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:bucket,0))"),
        {"bucket": str(obligation_id)},
    )


async def _save_rule_version(
    session: AsyncSession, values: dict[str, Any], *, actor_id: UUID, rule_id: UUID | None = None
) -> tuple[UUID, dict[str, Any]]:
    await _future_date(session, values["vigente_desde"])
    await _lock_rule_bucket(session, values["obligacion_id"])
    await session.execute(
        text("SELECT obligacion_id FROM public.obligacion WHERE obligacion_id=:id FOR UPDATE"),
        {"id": values["obligacion_id"]},
    )
    await _validate_rule_relations(session, AdminNormativeRuleWrite.model_validate(values))
    rows = (
        (
            await session.execute(
                text(
                    "SELECT * FROM public.regla_obligacion WHERE obligacion_id=:id AND activo "
                    "ORDER BY vigente_desde DESC NULLS FIRST FOR UPDATE"
                ),
                {"id": values["obligacion_id"]},
            )
        )
        .mappings()
        .all()
    )
    previous = None
    for row in rows:
        if rule_id is not None and row["regla_obligacion_id"] == rule_id:
            previous = row
            continue
        if not _rule_conditions_overlap(
            row, values, values["vigente_desde"], values["vigente_hasta"]
        ):
            continue
        matching = (
            all(row[field] == values[field] for field in _PROFILE_FIELDS)
            and row["noveno_digito_desde"] == values["noveno_digito_desde"]
            and row["noveno_digito_hasta"] == values["noveno_digito_hasta"]
            and row["prioridad"] == values["prioridad"]
        )
        if not matching or (
            row["vigente_desde"] is not None and row["vigente_desde"] >= values["vigente_desde"]
        ):
            raise ConflictError(
                "ADMIN_NORMATIVE_RULE_OVERLAP",
                "La regla se solapa con otra regla de igual prioridad y condiciones compatibles.",
            )
        if previous is None or (row["vigente_desde"] or date.min) > (
            previous["vigente_desde"] or date.min
        ):
            previous = row
    if previous is not None and (
        previous["vigente_hasta"] is None or previous["vigente_hasta"] >= values["vigente_desde"]
    ):
        prior_end = values["vigente_desde"] - timedelta(days=1)
        before_previous = {key: previous[key] for key in _RULE_COLUMNS.split(",")}
        await session.execute(
            text(
                "UPDATE public.regla_obligacion SET vigente_hasta=:end,updated_by=:actor "
                "WHERE regla_obligacion_id=:id"
            ),
            {"id": previous["regla_obligacion_id"], "end": prior_end, "actor": actor_id},
        )
        after_previous = dict(before_previous) | {"vigente_hasta": prior_end}
        await record_change(
            session,
            table="regla_obligacion",
            record_id=previous["regla_obligacion_id"],
            action="UPDATE",
            before=_snapshot(before_previous),
            after=_snapshot(after_previous),
            actor_id=actor_id,
        )
    created_id = uuid4()
    params = {field: values[field] for field in _RULE_COLUMNS.split(",")}
    params.update({"id": created_id, "actor": actor_id})
    await session.execute(_RULE_INSERT, params)
    await record_change(
        session,
        table="regla_obligacion",
        record_id=created_id,
        action="INSERT",
        after=_snapshot(values),
        actor_id=actor_id,
    )
    return created_id, values


async def create_admin_normative_rule(
    session: AsyncSession, payload: AdminNormativeRuleWrite, *, actor_id: UUID
) -> dict[str, Any]:
    values = _rule_values(payload)
    rule_id, saved = await _save_rule_version(session, values, actor_id=actor_id)
    return {"id": str(rule_id), **_snapshot(saved)}


async def update_admin_normative_rule(
    session: AsyncSession, rule_id: UUID, payload: AdminNormativeRuleWrite, *, actor_id: UUID
) -> dict[str, Any]:
    row = (
        (
            await session.execute(
                text(
                    "SELECT * FROM public.regla_obligacion WHERE regla_obligacion_id=:id FOR UPDATE"
                ),
                {"id": rule_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("ADMIN_NORMATIVE_RULE_NOT_FOUND", "No encontramos la regla solicitada.")
    if payload.obligacion_id != row["obligacion_id"]:
        raise ConflictError(
            "ADMIN_NORMATIVE_RULE_OBLIGATION_IMMUTABLE",
            "Una versión de regla no puede cambiar de obligación.",
        )
    if (
        row["activo"]
        and row["vigente_desde"] is not None
        and payload.vigente_desde <= row["vigente_desde"]
    ):
        raise ConflictError(
            "ADMIN_NORMATIVE_VERSION_ORDER_INVALID",
            "La nueva versión de regla debe iniciar después de la versión existente.",
        )
    values = _rule_values(payload)
    new_id, saved = await _save_rule_version(session, values, actor_id=actor_id, rule_id=rule_id)
    return {"id": str(new_id), **_snapshot(saved)}


def _parameter_values(payload: AdminNormativeParameterWrite) -> dict[str, Any]:
    _check_validity(payload.vigente_desde, payload.vigente_hasta)
    code = payload.codigo.strip().upper()
    value = payload.valor
    if payload.tipo_valor in {"NUMERO", "PORCENTAJE", "MONTO"}:
        if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
            raise UnprocessableError(
                "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
                "El valor numérico no es válido.",
                field_errors={"valor": ["Ingresa un número finito."]},
            )
        try:
            parsed = Decimal(str(value))
        except InvalidOperation as exc:
            raise UnprocessableError(
                "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
                "El valor numérico no es válido.",
                field_errors={"valor": ["Ingresa un número finito."]},
            ) from exc
        if not parsed.is_finite():
            raise UnprocessableError(
                "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
                "El valor numérico no es válido.",
                field_errors={"valor": ["Ingresa un número finito."]},
            )
        value = float(parsed)
        if not math.isfinite(value):
            raise UnprocessableError(
                "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
                "El valor numérico excede el rango admitido.",
                field_errors={"valor": ["Ingresa un número finito dentro del rango admitido."]},
            )
    elif payload.tipo_valor == "TEXTO" and not isinstance(value, str):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
            "El valor de texto no es válido.",
            field_errors={"valor": ["Ingresa texto."]},
        )
    elif payload.tipo_valor == "TABLA" and not isinstance(value, dict):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
            "El valor de tabla no es válido.",
            field_errors={"valor": ["Ingresa un objeto JSON."]},
        )
    if payload.tipo_valor == "TABLA" and not _is_safe_json_value(value):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
            "La tabla contiene valores JSON inválidos o demasiado profundos.",
            field_errors={"valor": ["Usa solo valores JSON finitos con profundidad acotada."]},
        )
    if code == "DIA_VENCIMIENTO_RUC":
        valid = (
            isinstance(value, dict)
            and set(value) == {str(digit) for digit in range(10)}
            and all(
                isinstance(day, int) and not isinstance(day, bool) and 1 <= day <= 31
                for day in value.values()
            )
        )
        if not valid:
            raise UnprocessableError(
                "ADMIN_NORMATIVE_PARAMETER_VALUE_INVALID",
                "La tabla de vencimientos del RUC debe incluir los dígitos 0 a 9 "
                "y días del 1 al 31.",
                field_errors={"valor": ["Completa los diez dígitos con días válidos."]},
            )
    return {
        "norma_legal_id": payload.norma_legal_id,
        "codigo": code,
        "nombre": _required_text(payload.nombre, "nombre", 180),
        "categoria": payload.categoria,
        "descripcion": payload.descripcion.strip() if payload.descripcion else None,
        "tipo_valor": payload.tipo_valor,
        "valor": value,
        "unidad": payload.unidad.strip() if payload.unidad else None,
        "fuente": _required_text(payload.fuente, "fuente", 2000),
        "vigente_desde": payload.vigente_desde,
        "vigente_hasta": payload.vigente_hasta,
        "activo": payload.activo,
    }


def _is_safe_json_value(value: Any, depth: int = 0) -> bool:
    if depth > 16:
        return False
    if value is None or isinstance(value, (str, bool, int)):
        return True
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, Decimal):
        return value.is_finite()
    if isinstance(value, list):
        return all(_is_safe_json_value(item, depth + 1) for item in value)
    if isinstance(value, dict):
        return all(
            isinstance(key, str) and _is_safe_json_value(item, depth + 1)
            for key, item in value.items()
        )
    return False


async def _save_parameter_version(
    session: AsyncSession, values: dict[str, Any], *, actor_id: UUID
) -> UUID:
    await _future_date(session, values["vigente_desde"])
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:bucket,0))"),
        {"bucket": values["codigo"]},
    )
    rows = (
        (
            await session.execute(
                text(
                    "SELECT * FROM public.parametro_normativo WHERE codigo=:code AND activo "
                    "ORDER BY vigente_desde DESC NULLS LAST FOR UPDATE"
                ),
                {"code": values["codigo"]},
            )
        )
        .mappings()
        .all()
    )
    previous = rows[0] if rows else None
    if previous is not None:
        previous_start = previous["vigente_desde"] or date.min
        if values["vigente_desde"] <= previous_start:
            raise ConflictError(
                "ADMIN_NORMATIVE_VERSION_ORDER_INVALID",
                "La nueva versión debe iniciar después de la última versión activa.",
            )
        if (
            previous["vigente_hasta"] is None
            or previous["vigente_hasta"] >= values["vigente_desde"]
        ):
            before = {key: previous[key] for key in _PARAMETER_COLUMNS.split(",")}
            previous_end = values["vigente_desde"] - timedelta(days=1)
            await session.execute(
                text(
                    "UPDATE public.parametro_normativo SET vigente_hasta=:end,updated_by=:actor "
                    "WHERE parametro_normativo_id=:id"
                ),
                {"id": previous["parametro_normativo_id"], "end": previous_end, "actor": actor_id},
            )
            await record_change(
                session,
                table="parametro_normativo",
                record_id=previous["parametro_normativo_id"],
                action="UPDATE",
                before=_snapshot(before),
                after=_snapshot(before | {"vigente_hasta": previous_end}),
                actor_id=actor_id,
            )
    if values["norma_legal_id"] is not None and not await session.scalar(
        text("SELECT EXISTS(SELECT 1 FROM public.norma_legal WHERE norma_legal_id=:id)"),
        {"id": values["norma_legal_id"]},
    ):
        raise UnprocessableError(
            "ADMIN_NORMATIVE_RELATION_INVALID",
            "La norma seleccionada no existe.",
            field_errors={"norma_legal_id": ["Selecciona una norma existente."]},
        )
    param_id = uuid4()
    try:
        await session.execute(
            _PARAMETER_INSERT,
            {
                "id": param_id,
                "norm": values["norma_legal_id"],
                "code": values["codigo"],
                "name": values["nombre"],
                "category": values["categoria"],
                "description": values["descripcion"],
                "kind": values["tipo_valor"],
                "value": values["valor"],
                "unit": values["unidad"],
                "source": values["fuente"],
                "start": values["vigente_desde"],
                "end": values["vigente_hasta"],
                "active": values["activo"],
                "actor": actor_id,
            },
        )
    except IntegrityError as exc:
        raise ConflictError(
            "ADMIN_NORMATIVE_VERSION_OVERLAP",
            "La nueva vigencia se solapa con otra versión activa.",
        ) from exc
    await record_change(
        session,
        table="parametro_normativo",
        record_id=param_id,
        action="INSERT",
        after=_snapshot(values),
        actor_id=actor_id,
    )
    return param_id


async def create_admin_normative_parameter(
    session: AsyncSession, payload: AdminNormativeParameterWrite, *, actor_id: UUID
) -> dict[str, Any]:
    values = _parameter_values(payload)
    param_id = await _save_parameter_version(session, values, actor_id=actor_id)
    return {"id": str(param_id), **_snapshot(values)}


async def update_admin_normative_parameter(
    session: AsyncSession, param_id: UUID, payload: AdminNormativeParameterWrite, *, actor_id: UUID
) -> dict[str, Any]:
    row = (
        (
            await session.execute(
                text("SELECT * FROM public.parametro_normativo WHERE parametro_normativo_id=:id"),
                {"id": param_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "ADMIN_NORMATIVE_PARAMETER_NOT_FOUND", "No encontramos el parámetro solicitado."
        )
    values = _parameter_values(payload)
    if values["codigo"] != row["codigo"]:
        raise ConflictError(
            "ADMIN_NORMATIVE_CODE_IMMUTABLE",
            "El código de un parámetro versionado no se puede cambiar.",
        )
    next_id = await _save_parameter_version(session, values, actor_id=actor_id)
    return {"id": str(next_id), **_snapshot(values)}
