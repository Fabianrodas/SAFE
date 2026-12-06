"""Persistent CRUD for the administrative catalogs used across SAFE."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.admin.master_catalog_schemas import (
    AdminActivityWrite,
    AdminClusterWrite,
    AdminSpecialtyWrite,
    AdminStructureWrite,
    AdminTaxpayerTypeWrite,
    MasterCollection,
)


@dataclass(frozen=True)
class _Spec:
    table: str
    id_column: str
    schema: type
    fields: tuple[str, ...]
    order: str
    actor_columns: bool = False


_SPECS: dict[MasterCollection, _Spec] = {
    "clusters": _Spec(
        "cluster_industria",
        "cluster_id",
        AdminClusterWrite,
        ("codigo", "nombre", "descripcion", "activo"),
        "nombre,codigo",
    ),
    "activities": _Spec(
        "actividad_economica",
        "actividad_economica_id",
        AdminActivityWrite,
        (
            "codigo_ciiu",
            "nombre",
            "descripcion",
            "sector",
            "categoria",
            "cluster_predeterminado_id",
            "activo",
        ),
        "codigo_ciiu",
    ),
    "structures": _Spec(
        "estructura_societaria",
        "estructura_societaria_id",
        AdminStructureWrite,
        ("codigo", "nombre", "descripcion", "tipo_persona", "activo"),
        "nombre,codigo",
    ),
    "taxpayer-types": _Spec(
        "tipo_contribuyente",
        "tipo_contribuyente_id",
        AdminTaxpayerTypeWrite,
        (
            "codigo",
            "nombre",
            "descripcion",
            "tipo_persona",
            "regimen_tributario",
            "obligado_contabilidad",
            "contribuyente_especial",
            "agente_retencion",
            "gran_contribuyente",
            "declara_iva",
            "periodicidad_iva",
            "declara_renta",
            "emite_factura",
            "activo",
        ),
        "nombre,codigo",
    ),
    "specialties": _Spec(
        "especialidad_profesional",
        "especialidad_id",
        AdminSpecialtyWrite,
        ("codigo", "nombre", "categoria", "descripcion", "activo"),
        "nombre,codigo",
        True,
    ),
}

_OUTPUT_KEYS = {
    "clusters": "clusters",
    "activities": "activities",
    "structures": "structures",
    "taxpayer-types": "taxpayer_types",
    "specialties": "specialties",
}


def _values(row: Any, id_column: str) -> dict[str, Any]:
    values = dict(row)
    values["id"] = str(values.pop(id_column))
    for key, value in tuple(values.items()):
        if isinstance(value, UUID):
            values[key] = str(value)
        elif hasattr(value, "value"):
            values[key] = value.value
    return values


async def list_admin_master_catalog(session: AsyncSession) -> dict[str, Any]:
    result: dict[str, Any] = {}
    tables: list[str] = []
    for collection, spec in _SPECS.items():
        rows = (
            (
                await session.execute(
                    text(
                        f"SELECT * FROM public.{spec.table} ORDER BY {spec.order} LIMIT 10000"  # noqa: S608
                    )
                )
            )
            .mappings()
            .all()
        )
        result[_OUTPUT_KEYS[collection]] = [_values(row, spec.id_column) for row in rows]
        tables.append(spec.table)
    audits = (
        (
            await session.execute(
                text(
                    "SELECT a.auditoria_cambio_id,a.usuario_id,u.correo AS usuario_correo,"
                    "a.tabla_afectada,a.registro_id,a.accion,a.valores_anteriores,"
                    "a.valores_nuevos,a.created_at "
                    "FROM public.auditoria_cambio a "
                    "LEFT JOIN public.usuario u ON u.usuario_id=a.usuario_id "
                    "WHERE a.tabla_afectada=ANY(CAST(:tables AS varchar[])) "
                    "ORDER BY a.created_at DESC LIMIT 200"
                ),
                {"tables": tables},
            )
        )
        .mappings()
        .all()
    )
    result["audits"] = [
        {
            "id": str(row["auditoria_cambio_id"]),
            "usuario_id": str(row["usuario_id"]) if row["usuario_id"] else None,
            "usuario_correo": row["usuario_correo"],
            "tabla_afectada": row["tabla_afectada"],
            "registro_id": str(row["registro_id"]),
            "accion": row["accion"],
            "valores_anteriores": row["valores_anteriores"],
            "valores_nuevos": row["valores_nuevos"],
            "created_at": row["created_at"].isoformat(),
        }
        for row in audits
    ]
    return result


def _validate(collection: MasterCollection, payload: dict[str, Any]) -> dict[str, Any]:
    spec = _SPECS[collection]
    try:
        return TypeAdapter(spec.schema).validate_python(payload).model_dump(mode="python")
    except ValidationError as exc:
        raise UnprocessableError(
            "ADMIN_MASTER_CATALOG_INVALID", "Revisa los datos del catálogo."
        ) from exc


async def create_admin_master_record(
    session: AsyncSession, collection: MasterCollection, payload: dict[str, Any], *, actor_id: UUID
) -> dict[str, Any]:
    spec = _SPECS[collection]
    values = _validate(collection, payload)
    record_id = uuid4()
    columns = [spec.id_column, *spec.fields]
    placeholders = [":id", *(f":{field}" for field in spec.fields)]
    params: dict[str, Any] = {"id": record_id, **values}
    if spec.actor_columns:
        columns.extend(("created_by", "updated_by"))
        placeholders.extend((":actor", ":actor"))
        params["actor"] = actor_id
    try:
        row = (
            (
                await session.execute(
                    text(
                        f"INSERT INTO public.{spec.table} ({','.join(columns)}) "  # noqa: S608
                        f"VALUES ({','.join(placeholders)}) RETURNING *"
                    ),
                    params,
                )
            )
            .mappings()
            .one()
        )
    except IntegrityError as exc:
        raise ConflictError(
            "ADMIN_MASTER_CATALOG_CONFLICT", "El código ya existe o una referencia no es válida."
        ) from exc
    await record_change(
        session,
        table=spec.table,
        record_id=record_id,
        action="INSERT",
        after=values,
        actor_id=actor_id,
    )
    return _values(row, spec.id_column)


async def update_admin_master_record(
    session: AsyncSession,
    collection: MasterCollection,
    record_id: UUID,
    payload: dict[str, Any],
    *,
    actor_id: UUID,
) -> dict[str, Any]:
    spec = _SPECS[collection]
    payload = dict(payload)
    expected_updated_at = payload.pop("expected_updated_at", None)
    values = _validate(collection, payload)
    row = (
        (
            await session.execute(
                text(
                    f"SELECT * FROM public.{spec.table} WHERE {spec.id_column}=:id FOR UPDATE"  # noqa: S608
                ),
                {"id": record_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "ADMIN_MASTER_CATALOG_NOT_FOUND", "No encontramos el registro del catálogo."
        )
    if expected_updated_at is not None:
        try:
            expected = datetime.fromisoformat(str(expected_updated_at).replace("Z", "+00:00"))
        except ValueError as exc:
            raise UnprocessableError(
                "ADMIN_MASTER_CATALOG_REVISION_INVALID", "La versión del registro no es válida."
            ) from exc
        if row["updated_at"] != expected:
            raise ConflictError(
                "ADMIN_MASTER_CATALOG_STALE",
                "El catálogo cambió desde que abriste este registro. "
                "Recarga y vuelve a intentarlo.",
            )
    code_field = "codigo_ciiu" if collection == "activities" else "codigo"
    if values.get(code_field) != row[code_field]:
        raise ConflictError(
            "ADMIN_MASTER_CATALOG_CODE_IMMUTABLE",
            "El código identifica relaciones existentes y no se puede cambiar.",
        )
    previous = {field: row[field] for field in spec.fields}
    assignments = [f"{field}=:{field}" for field in spec.fields]
    if spec.actor_columns:
        assignments.extend(("updated_by=:actor", "updated_at=now()"))
    params = {**values, "id": record_id, "actor": actor_id}
    try:
        updated = (
            (
                await session.execute(
                    text(
                        f"UPDATE public.{spec.table} SET {','.join(assignments)} "  # noqa: S608
                        f"WHERE {spec.id_column}=:id RETURNING *"
                    ),
                    params,
                )
            )
            .mappings()
            .one()
        )
    except IntegrityError as exc:
        raise ConflictError(
            "ADMIN_MASTER_CATALOG_CONFLICT",
            "El cambio entra en conflicto con referencias existentes.",
        ) from exc
    await record_change(
        session,
        table=spec.table,
        record_id=record_id,
        action="UPDATE",
        before=previous,
        after=values,
        actor_id=actor_id,
    )
    return _values(updated, spec.id_column)
