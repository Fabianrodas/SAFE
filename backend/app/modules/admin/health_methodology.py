"""Admin switch "Metodología de salud validada": append-only versions with approver."""

from __future__ import annotations

from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change

_CURRENT = text(
    "SELECT methodology.metodologia_salud_id,methodology.version,methodology.validada,"
    "methodology.puntos_amarillo,methodology.aprobado_en,approver.correo AS aprobado_por_correo "
    "FROM public.metodologia_salud methodology "
    "LEFT JOIN public.usuario approver ON approver.usuario_id=methodology.aprobado_por "
    "ORDER BY methodology.version DESC LIMIT 1"
)
_INSERT = text(
    "INSERT INTO public.metodologia_salud "
    "(version,validada,puntos_amarillo,aprobado_por,aprobado_en,created_by) "
    "SELECT COALESCE(MAX(version),0)+1,:validada,:puntos_amarillo,"
    "CASE WHEN :validada THEN CAST(:actor_id AS uuid) END,"
    "CASE WHEN :validada THEN now() END,:actor_id "
    "FROM public.metodologia_salud RETURNING metodologia_salud_id"
)
_LOCK = text("LOCK TABLE public.metodologia_salud IN SHARE ROW EXCLUSIVE MODE")


class AdminHealthMethodologyWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    validada: bool
    puntos_amarillo: Decimal = Field(ge=0, le=100, max_digits=5, decimal_places=2)


class AdminHealthMethodologyResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int
    validada: bool
    puntos_amarillo: Decimal
    aprobado_por_correo: str | None
    aprobado_en: str | None


async def get_health_methodology(session: AsyncSession) -> AdminHealthMethodologyResponse:
    row = (await session.execute(_CURRENT)).mappings().one_or_none()
    if row is None:
        return AdminHealthMethodologyResponse(
            version=0,
            validada=False,
            puntos_amarillo=Decimal(55),
            aprobado_por_correo=None,
            aprobado_en=None,
        )
    return AdminHealthMethodologyResponse(
        version=row["version"],
        validada=row["validada"],
        puntos_amarillo=row["puntos_amarillo"],
        aprobado_por_correo=row["aprobado_por_correo"],
        aprobado_en=row["aprobado_en"].isoformat() if row["aprobado_en"] else None,
    )


async def set_health_methodology(
    session: AsyncSession, payload: AdminHealthMethodologyWrite, *, actor_id: UUID
) -> AdminHealthMethodologyResponse:
    await session.execute(_LOCK)
    new_id = await session.scalar(
        _INSERT,
        {
            "validada": payload.validada,
            "puntos_amarillo": payload.puntos_amarillo,
            "actor_id": actor_id,
        },
    )
    after = await get_health_methodology(session)
    values: dict[str, Any] = {
        "validada": after.validada,
        "puntos_amarillo": str(after.puntos_amarillo),
        "version": after.version,
    }
    await record_change(
        session,
        table="metodologia_salud",
        record_id=new_id,
        action="INSERT",
        after=values,
        actor_id=actor_id,
    )
    return after
