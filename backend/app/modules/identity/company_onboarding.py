"""Persist the first-entry Company tour and simulated plan handoff."""

from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, NotFoundError

_ONBOARDING_VIEW = text(
    "SELECT r.codigo AS role,o.estado,o.plan_codigo,o.tour_completado_en,"
    "o.pago_simulado_en,o.empresa_id FROM public.usuario u "
    "JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo "
    "LEFT JOIN public.onboarding_empresa o ON o.usuario_id=u.usuario_id "
    "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
)

_LOCK_ONBOARDING = text(
    "SELECT r.codigo AS role,o.estado,o.plan_codigo,o.tour_completado_en,"
    "o.pago_simulado_en,o.empresa_id FROM public.usuario u "
    "JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo "
    "LEFT JOIN public.onboarding_empresa o ON o.usuario_id=u.usuario_id "
    "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL "
    "FOR UPDATE OF u"
)


def _response(row: Any) -> dict[str, object]:
    return {
        "estado": row["estado"] or "COMPLETADO",
        "plan_codigo": row["plan_codigo"],
        "pago_simulado": row["pago_simulado_en"] is not None,
        "tour_completado_en": row["tour_completado_en"],
        "empresa_id": row["empresa_id"],
    }


async def _locked_row(session: AsyncSession, user_id: UUID) -> Any:
    row = (await session.execute(_LOCK_ONBOARDING, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise NotFoundError("ACCOUNT_NOT_FOUND", "No encontramos esta cuenta.")
    if row["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "El recorrido inicial es para cuentas Empresa."
        )
    return row


async def get_company_onboarding(session: AsyncSession, user_id: UUID) -> dict[str, object]:
    row = (await session.execute(_ONBOARDING_VIEW, {"user_id": user_id})).mappings().one_or_none()
    if row is None:
        raise NotFoundError("ACCOUNT_NOT_FOUND", "No encontramos esta cuenta.")
    if row["role"] != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "El recorrido inicial es para cuentas Empresa."
        )
    return _response(row)


async def complete_company_tour(session: AsyncSession, user_id: UUID) -> dict[str, object]:
    row = await _locked_row(session, user_id)
    if row["estado"] is None:
        return _response(row)
    if row["estado"] == "PENDIENTE_TOUR":
        await session.execute(
            text(
                "UPDATE public.onboarding_empresa SET estado='PENDIENTE_PLAN',"
                "tour_completado_en=COALESCE(tour_completado_en,now()),updated_at=now() "
                "WHERE usuario_id=:user_id"
            ),
            {"user_id": user_id},
        )
        row = (await session.execute(_ONBOARDING_VIEW, {"user_id": user_id})).mappings().one()
    return _response(row)


async def simulate_company_checkout(
    session: AsyncSession, user_id: UUID, plan_code: str
) -> dict[str, object]:
    row = await _locked_row(session, user_id)
    if row["estado"] == "PENDIENTE_TOUR":
        raise ConflictError(
            "ONBOARDING_TOUR_REQUIRED", "Completa el recorrido antes de escoger un plan."
        )
    if row["estado"] == "PENDIENTE_PLAN":
        await session.execute(
            text(
                "UPDATE public.onboarding_empresa SET estado='PENDIENTE_EMPRESA',"
                "plan_codigo=:plan_code,pago_simulado_en=now(),updated_at=now() "
                "WHERE usuario_id=:user_id AND estado='PENDIENTE_PLAN'"
            ),
            {"user_id": user_id, "plan_code": plan_code},
        )
        row = (await session.execute(_ONBOARDING_VIEW, {"user_id": user_id})).mappings().one()
        return _response(row)
    if row["pago_simulado_en"] is not None:
        # A retried confirmation cannot create another simulated purchase or change its plan.
        return _response(row)
    raise ConflictError(
        "ONBOARDING_ALREADY_COMPLETE", "Esta cuenta ya no necesita escoger un plan de inicio."
    )


async def ensure_company_registration_allowed(session: AsyncSession, user_id: UUID) -> None:
    row = (await session.execute(_ONBOARDING_VIEW, {"user_id": user_id})).mappings().one_or_none()
    if row is None or row["estado"] in (None, "COMPLETADO", "PENDIENTE_EMPRESA"):
        return
    raise ConflictError(
        "ONBOARDING_PLAN_REQUIRED",
        "Completa el recorrido y la compra simulada antes de registrar tu empresa.",
    )


async def mark_company_registered(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> None:
    await session.execute(
        text(
            "UPDATE public.onboarding_empresa SET estado='COMPLETADO',"
            "empresa_id=COALESCE(empresa_id,:company_id),updated_at=now() "
            "WHERE usuario_id=:user_id AND estado IN ('PENDIENTE_EMPRESA','COMPLETADO')"
        ),
        {"user_id": user_id, "company_id": company_id},
    )
