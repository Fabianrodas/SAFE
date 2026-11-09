"""Indicadores principales elegidos por cada empresa (cuatro, en orden)."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import AuditAction, record_change
from app.core.errors import ForbiddenError, NotFoundError, UnprocessableError

MAIN_INDICATOR_COUNT = 4


class MainIndicatorsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    codigos: list[str] = Field(min_length=MAIN_INDICATOR_COUNT, max_length=MAIN_INDICATOR_COUNT)

    @field_validator("codigos")
    @classmethod
    def _distinct(cls, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise ValueError("No repitas indicadores.")
        return value


class MainIndicatorsResponse(BaseModel):
    codigos: list[str]


async def _require_owner(session: AsyncSession, user_id: UUID, company_id: UUID) -> None:
    role = await session.scalar(
        text(
            "SELECT role.codigo FROM public.usuario account "
            "JOIN public.rol role ON role.rol_id=account.rol_id "
            "JOIN public.empresa company ON company.usuario_id=account.usuario_id "
            "AND company.empresa_id=:company_id AND company.estado='ACTIVA' "
            "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
            "AND account.deleted_at IS NULL"
        ),
        {"user_id": user_id, "company_id": company_id},
    )
    if role is None:
        raise NotFoundError("COMPANY_NOT_FOUND", "No encontramos la empresa solicitada.")
    if role != "EMPRESA":
        raise ForbiddenError("MAIN_INDICATORS_FORBIDDEN", "Solo una cuenta Empresa puede hacerlo.")


async def _current(session: AsyncSession, company_id: UUID) -> list[str]:
    rows = await session.execute(
        text(
            "SELECT indicador_codigo FROM public.indicador_principal_empresa "
            "WHERE empresa_id=:company_id ORDER BY posicion"
        ),
        {"company_id": company_id},
    )
    return [str(code) for code in rows.scalars().all()]


async def get_main_indicators(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> MainIndicatorsResponse:
    await _require_owner(session, user_id, company_id)
    return MainIndicatorsResponse(codigos=await _current(session, company_id))


async def save_main_indicators(
    session: AsyncSession, user_id: UUID, company_id: UUID, payload: MainIndicatorsRequest
) -> MainIndicatorsResponse:
    await _require_owner(session, user_id, company_id)
    known = set(
        (
            await session.execute(
                text("SELECT codigo FROM public.indicador WHERE activo AND codigo = ANY(:codes)"),
                {"codes": payload.codigos},
            )
        )
        .scalars()
        .all()
    )
    unknown = [code for code in payload.codigos if code not in known]
    if unknown:
        raise UnprocessableError(
            "MAIN_INDICATORS_UNKNOWN",
            "Algún indicador no existe o no está activo.",
            field_errors={"codigos": [f"Desconocido: {code}" for code in unknown]},
        )
    before = await _current(session, company_id)
    await session.execute(
        text("DELETE FROM public.indicador_principal_empresa WHERE empresa_id=:company_id"),
        {"company_id": company_id},
    )
    for position, code in enumerate(payload.codigos, start=1):
        await session.execute(
            text(
                "INSERT INTO public.indicador_principal_empresa "
                "(empresa_id,posicion,indicador_codigo) VALUES (:company_id,:position,:code)"
            ),
            {"company_id": company_id, "position": position, "code": code},
        )
    action: AuditAction = "UPDATE" if before else "INSERT"
    await record_change(
        session,
        table="indicador_principal_empresa",
        record_id=company_id,
        action=action,
        before={"codigos": before} if before else None,
        after={"codigos": payload.codigos},
        actor_id=user_id,
    )
    return MainIndicatorsResponse(codigos=list(payload.codigos))
