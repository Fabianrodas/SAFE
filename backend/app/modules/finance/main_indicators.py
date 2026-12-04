"""Indicadores principales elegidos por cada empresa (cuatro, en orden)."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import AuditAction, record_change
from app.core.errors import ForbiddenError, NotFoundError, UnprocessableError
from app.modules.finance.indicators import _catalog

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


class FinancialIndicatorCatalogItem(BaseModel):
    codigo: str
    factor: Literal["LIQUIDEZ", "SOLVENCIA", "GESTION", "RENTABILIDAD"]
    nombre: str
    descripcion: str | None
    formula: str
    unidad: str | None
    version_formula: str
    umbral_bueno: str | None
    umbral_regular: str | None
    mejor_si_mayor: bool | None
    es_principal: bool


class FinancialIndicatorCatalogResponse(BaseModel):
    indicadores: list[FinancialIndicatorCatalogItem]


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


async def _company_cluster(session: AsyncSession, company_id: UUID) -> UUID:
    cluster_id = await session.scalar(
        text(
            "SELECT activity.cluster_predeterminado_id "
            "FROM public.empresa company "
            "JOIN public.actividad_economica activity "
            "ON activity.actividad_economica_id=company.actividad_economica_id "
            "WHERE company.empresa_id=:company_id AND company.estado='ACTIVA'"
        ),
        {"company_id": company_id},
    )
    if not isinstance(cluster_id, UUID):
        raise NotFoundError("COMPANY_NOT_FOUND", "No encontramos la empresa solicitada.")
    return cluster_id


async def get_company_financial_indicator_catalog(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> FinancialIndicatorCatalogResponse:
    await _require_owner(session, user_id, company_id)
    cluster_id = await _company_cluster(session, company_id)
    _, indicators = await _catalog(session, cluster_id)
    return FinancialIndicatorCatalogResponse(
        indicadores=[
            FinancialIndicatorCatalogItem(
                codigo=str(row["codigo"]),
                factor=str(row["factor"]),
                nombre=str(row["nombre"]),
                descripcion=str(row["descripcion"]) if row["descripcion"] is not None else None,
                formula=str(row["formula"]),
                unidad=str(row["unidad"]) if row["unidad"] is not None else None,
                version_formula=str(row["version_formula"]),
                umbral_bueno=(
                    str(row["umbral_bueno"]) if row["umbral_bueno"] is not None else None
                ),
                umbral_regular=(
                    str(row["umbral_regular"]) if row["umbral_regular"] is not None else None
                ),
                mejor_si_mayor=row["mejor_si_mayor"],
                es_principal=bool(row["es_principal"]),
            )
            for row in indicators
        ]
    )


async def get_main_indicators(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> MainIndicatorsResponse:
    await _require_owner(session, user_id, company_id)
    return MainIndicatorsResponse(codigos=await _current(session, company_id))


async def save_main_indicators(
    session: AsyncSession, user_id: UUID, company_id: UUID, payload: MainIndicatorsRequest
) -> MainIndicatorsResponse:
    await _require_owner(session, user_id, company_id)
    cluster_id = await _company_cluster(session, company_id)
    _, available_indicators = await _catalog(session, cluster_id)
    known = {str(row["codigo"]) for row in available_indicators}
    unknown = [code for code in payload.codigos if code not in known]
    if unknown:
        raise UnprocessableError(
            "MAIN_INDICATORS_UNKNOWN",
            "Algún indicador no está disponible para el sector de tu empresa.",
            field_errors={
                "codigos": [f"No disponible para este sector: {code}" for code in unknown]
            },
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
