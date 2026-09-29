"""Read-only reference-tour access for company users without an owned company."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError
from app.modules.companies.schemas import CompanyDemoResponse

_TOUR_ELIGIBILITY = text(
    """
    SELECT role.codigo AS role,
           EXISTS (SELECT 1 FROM public.empresa WHERE usuario_id=:user_id) AS has_company
    FROM public.usuario AS user_row
    JOIN public.rol AS role ON role.rol_id=user_row.rol_id AND role.activo
    WHERE user_row.usuario_id=:user_id AND user_row.estado='ACTIVO'
      AND user_row.deleted_at IS NULL
    """
)


async def get_company_demo(session: AsyncSession, user_id: UUID) -> CompanyDemoResponse:
    row = (await session.execute(_TOUR_ELIGIBILITY, {"user_id": user_id})).mappings().one_or_none()
    if row is None or row["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "El tour está disponible para cuentas Empresa."
        )
    if row["has_company"]:
        raise ConflictError(
            "COMPANY_ALREADY_REGISTERED",
            "El modo Tour solo está disponible antes de registrar una empresa.",
        )
    return CompanyDemoResponse(
        mode="TOUR",
        is_demo=True,
        read_only=True,
        dataset="frontend/src/portal/data/semilla-portal.ts",
        notice="Datos ficticios de referencia; no representan una empresa real.",
    )
