"""Specialty sets owned by a collaborator; writes hold the profile row lock."""

from uuid import UUID

from sqlalchemy import bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import UnprocessableError
from app.modules.collaborators.schemas import (
    CollaboratorSpecialtyRequest,
    CollaboratorSpecialtyResponse,
    SpecialtyCatalogItem,
)

_ASSIGNMENTS = text(
    "SELECT e.especialidad_id,s.codigo,s.nombre,s.categoria,s.activo AS activo_catalogo,"
    "e.es_principal,e.anios_experiencia FROM public.colaborador_especialidad e "
    "JOIN public.especialidad_profesional s USING (especialidad_id) "
    "WHERE e.colaborador_id=:id AND e.activo "
    "ORDER BY e.es_principal DESC,s.nombre,s.especialidad_id"
)


async def get_specialty_context(session: AsyncSession, collaborator_id: UUID) -> dict[str, object]:
    assignments = (await session.execute(_ASSIGNMENTS, {"id": collaborator_id})).mappings().all()
    catalog = (
        (
            await session.execute(
                text(
                    "SELECT especialidad_id AS id,codigo,nombre,categoria "
                    "FROM public.especialidad_profesional WHERE activo "
                    "ORDER BY nombre,especialidad_id"
                )
            )
        )
        .mappings()
        .all()
    )
    return {
        "especialidades": [
            CollaboratorSpecialtyResponse.model_validate(row) for row in assignments
        ],
        "catalogo_especialidades": [SpecialtyCatalogItem.model_validate(row) for row in catalog],
    }


async def replace_specialty_set(
    session: AsyncSession,
    collaborator_id: UUID,
    actor_id: UUID,
    requested: list[CollaboratorSpecialtyRequest],
) -> None:
    """Replace one active set under the caller's collaborator lock and transaction."""
    ids = [item.especialidad_id for item in requested]
    available = (
        (
            await session.execute(
                text(
                    "SELECT especialidad_id FROM public.especialidad_profesional "
                    "WHERE especialidad_id IN :ids AND activo FOR SHARE"
                ).bindparams(bindparam("ids", expanding=True)),
                {"ids": ids},
            )
        )
        .scalars()
        .all()
    )
    if set(available) != set(ids):
        raise UnprocessableError(
            "SPECIALTY_UNAVAILABLE", "Selecciona especialidades activas del catálogo."
        )
    current = (await session.execute(_ASSIGNMENTS, {"id": collaborator_id})).mappings().all()
    fields = ("especialidad_id", "es_principal", "anios_experiencia")
    before = sorted(
        [
            {
                field: str(row[field]) if field == "especialidad_id" else row[field]
                for field in fields
            }
            for row in current
        ],
        key=lambda row: str(row["especialidad_id"]),
    )
    after = sorted(
        [item.model_dump(mode="json") for item in requested],
        key=lambda row: str(row["especialidad_id"]),
    )
    if before == after:
        return
    await session.execute(
        text(
            "UPDATE public.colaborador_especialidad SET activo=false,es_principal=false "
            "WHERE colaborador_id=:id"
        ),
        {"id": collaborator_id},
    )
    for item in requested:
        await session.execute(
            text(
                "INSERT INTO public.colaborador_especialidad "
                "(colaborador_id,especialidad_id,es_principal,anios_experiencia,activo) "
                "VALUES (:collaborator,:specialty,:principal,:years,true) "
                "ON CONFLICT ON CONSTRAINT uq_colaborador_especialidad DO UPDATE "
                "SET activo=true,es_principal=EXCLUDED.es_principal,"
                "anios_experiencia=EXCLUDED.anios_experiencia"
            ),
            {
                "collaborator": collaborator_id,
                "specialty": item.especialidad_id,
                "principal": item.es_principal,
                "years": item.anios_experiencia,
            },
        )
    await record_change(
        session,
        table="colaborador",
        record_id=collaborator_id,
        actor_id=actor_id,
        action="UPDATE",
        before={"especialidades": before},
        after={"especialidades": after},
    )
