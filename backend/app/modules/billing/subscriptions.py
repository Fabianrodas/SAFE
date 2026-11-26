"""Subscription trial and account lifecycle rules."""

from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.modules.billing.entitlements import get_entitlements


async def ensure_initial_trial(session: AsyncSession, user_id: UUID) -> None:
    """Create one Esencial trial on the verified Empresa user's first login."""
    role = await session.scalar(
        text(
            "SELECT r.codigo FROM public.usuario u JOIN public.rol r USING(rol_id) "
            "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
        ),
        {"user_id": user_id},
    )
    if role != "EMPRESA":
        return
    if await session.scalar(
        text(
            "SELECT true FROM public.onboarding_empresa "
            "WHERE usuario_id=:user_id AND pago_simulado_en IS NOT NULL"
        ),
        {"user_id": user_id},
    ):
        return
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"subscription:{user_id}"},
    )
    if await session.scalar(
        text("SELECT true FROM public.suscripcion WHERE usuario_id=:user_id LIMIT 1"),
        {"user_id": user_id},
    ):
        return
    plan_id = await session.scalar(
        text(
            "SELECT plan_id FROM public.plan WHERE codigo='ESENCIAL' AND activo "
            "AND disponible_venta AND dias_prueba>0 FOR SHARE"
        )
    )
    if plan_id is None:
        return
    await session.execute(
        text(
            "INSERT INTO public.suscripcion "
            "(usuario_id,plan_id,estado,fecha_inicio,fecha_fin,proxima_renovacion,"
            "renovacion_automatica) "
            "SELECT :user_id,plan_id,'PRUEBA',CURRENT_DATE,"
            "CURRENT_DATE + dias_prueba - 1,CURRENT_DATE + dias_prueba,true "
            "FROM public.plan WHERE plan_id=:plan_id"
        ),
        {"user_id": user_id, "plan_id": plan_id},
    )


async def _lock_subscription(session: AsyncSession, user_id: UUID) -> Any:
    role = await session.scalar(
        text(
            "SELECT r.codigo FROM public.usuario u JOIN public.rol r USING(rol_id) "
            "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
        ),
        {"user_id": user_id},
    )
    if role != "EMPRESA":
        raise ForbiddenError(
            "COMPANY_ROLE_REQUIRED", "La suscripción pertenece a una cuenta Empresa."
        )
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"subscription:{user_id}"},
    )
    await session.execute(
        text(
            "UPDATE public.suscripcion SET estado='VENCIDA', "
            "proximo_plan_id=NULL,cambio_plan_efectivo_en=NULL "
            "WHERE usuario_id=:user_id AND estado IN ('PRUEBA','ACTIVA','CANCELADA') "
            "AND fecha_fin<CURRENT_DATE"
        ),
        {"user_id": user_id},
    )
    row = (
        (
            await session.execute(
                text(
                    "SELECT suscripcion_id,estado,fecha_inicio,fecha_fin,proxima_renovacion,"
                    "renovacion_automatica,plan_id,proximo_plan_id,cambio_plan_efectivo_en "
                    "FROM public.suscripcion WHERE usuario_id=:user_id "
                    "ORDER BY fecha_inicio DESC,created_at DESC LIMIT 1 FOR UPDATE"
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError(
            "SUBSCRIPTION_NOT_FOUND", "Esta cuenta todavía no tiene una suscripción."
        )
    return row


async def subscription_view(session: AsyncSession, user_id: UUID) -> dict[str, object]:
    row = await _lock_subscription(session, user_id)
    current_plan = (
        (
            await session.execute(
                text(
                    "SELECT codigo,nombre,precio_mensual,moneda,dias_prueba FROM public.plan "
                    "WHERE plan_id=:id"
                ),
                {"id": row["plan_id"]},
            )
        )
        .mappings()
        .one()
    )
    upcoming_plan = None
    if row["proximo_plan_id"] is not None:
        upcoming_plan = (
            (
                await session.execute(
                    text(
                        "SELECT codigo,nombre,precio_mensual,moneda FROM public.plan "
                        "WHERE plan_id=:id"
                    ),
                    {"id": row["proximo_plan_id"]},
                )
            )
            .mappings()
            .one()
        )
    entitlements = await get_entitlements(session, user_id)
    return {
        "estado": row["estado"],
        "fecha_inicio": row["fecha_inicio"],
        "fecha_fin": row["fecha_fin"],
        "proxima_renovacion": row["proxima_renovacion"],
        "renovacion_automatica": row["renovacion_automatica"],
        "fecha_cancelacion": await session.scalar(
            text("SELECT fecha_cancelacion FROM public.suscripcion WHERE suscripcion_id=:id"),
            {"id": row["suscripcion_id"]},
        ),
        "plan": {
            "codigo": current_plan["codigo"],
            "nombre": current_plan["nombre"],
            "precio_mensual": str(current_plan["precio_mensual"]),
            "moneda": current_plan["moneda"].strip(),
            "dias_prueba": current_plan["dias_prueba"],
        },
        "proximo_plan": None
        if upcoming_plan is None
        else {
            "codigo": upcoming_plan["codigo"],
            "nombre": upcoming_plan["nombre"],
            "precio_mensual": str(upcoming_plan["precio_mensual"]),
            "moneda": upcoming_plan["moneda"].strip(),
        },
        "cambio_plan_efectivo_en": row["cambio_plan_efectivo_en"],
        "has_entitlements": entitlements["has_entitlements"],
    }


async def set_auto_renewal(
    session: AsyncSession, user_id: UUID, enabled: bool
) -> dict[str, object]:
    row = await _lock_subscription(session, user_id)
    if row["estado"] not in ("PRUEBA", "ACTIVA"):
        raise ConflictError(
            "SUBSCRIPTION_TRANSITION_INVALID", "No se puede cambiar la renovación en este estado."
        )
    await session.execute(
        text(
            "UPDATE public.suscripcion SET renovacion_automatica=:enabled WHERE suscripcion_id=:id"
        ),
        {"enabled": enabled, "id": row["suscripcion_id"]},
    )
    return await subscription_view(session, user_id)


async def cancel_subscription(
    session: AsyncSession, user_id: UUID, reason: str | None
) -> dict[str, object]:
    row = await _lock_subscription(session, user_id)
    if row["estado"] not in ("PRUEBA", "ACTIVA"):
        raise ConflictError(
            "SUBSCRIPTION_TRANSITION_INVALID", "Esta suscripción ya no se puede cancelar."
        )
    await session.execute(
        text(
            "UPDATE public.suscripcion SET estado='CANCELADA',renovacion_automatica=false,"
            "fecha_cancelacion=now(),fecha_fin=COALESCE(proxima_renovacion-1,fecha_fin,CURRENT_DATE),"
            "motivo_cancelacion=:reason,proximo_plan_id=NULL,cambio_plan_efectivo_en=NULL "
            "WHERE suscripcion_id=:id"
        ),
        {"reason": reason.strip()[:500] if reason else None, "id": row["suscripcion_id"]},
    )
    return await subscription_view(session, user_id)


async def schedule_plan_change(
    session: AsyncSession, user_id: UUID, plan_code: str
) -> dict[str, object]:
    plan_code = plan_code.strip().upper()
    row = await _lock_subscription(session, user_id)
    if row["estado"] not in ("PRUEBA", "ACTIVA"):
        raise ConflictError(
            "SUBSCRIPTION_TRANSITION_INVALID", "No se puede cambiar el plan en este estado."
        )
    if row["proximo_plan_id"] is not None:
        raise ConflictError(
            "PLAN_CHANGE_ALREADY_SCHEDULED", "Ya existe un cambio de plan programado."
        )
    if not row["renovacion_automatica"]:
        raise ConflictError(
            "SUBSCRIPTION_RENEWAL_DISABLED",
            "Activa la renovación automática antes de programar un cambio de plan.",
        )
    plan = (
        (
            await session.execute(
                text(
                    "SELECT plan_id,codigo FROM public.plan WHERE codigo=:code "
                    "AND activo AND disponible_venta FOR SHARE"
                ),
                {"code": plan_code},
            )
        )
        .mappings()
        .one_or_none()
    )
    if plan is None:
        raise ConflictError("PLAN_NOT_AVAILABLE", "El plan solicitado no está disponible.")
    if plan["plan_id"] == row["plan_id"]:
        raise ConflictError("PLAN_CHANGE_INVALID", "El plan solicitado ya está activo.")
    await session.execute(
        text(
            "UPDATE public.suscripcion SET proximo_plan_id=:next_plan, "
            "cambio_plan_efectivo_en=COALESCE(proxima_renovacion,fecha_fin+1,CURRENT_DATE+30) "
            "WHERE suscripcion_id=:id"
        ),
        {"next_plan": plan["plan_id"], "id": row["suscripcion_id"]},
    )
    return await subscription_view(session, user_id)


async def cancel_scheduled_plan_change(session: AsyncSession, user_id: UUID) -> dict[str, object]:
    row = await _lock_subscription(session, user_id)
    if row["estado"] not in ("PRUEBA", "ACTIVA") or row["proximo_plan_id"] is None:
        raise ConflictError(
            "PLAN_CHANGE_NOT_SCHEDULED", "No hay un cambio de plan que se pueda deshacer."
        )
    await session.execute(
        text(
            "UPDATE public.suscripcion SET proximo_plan_id=NULL,cambio_plan_efectivo_en=NULL "
            "WHERE suscripcion_id=:id"
        ),
        {"id": row["suscripcion_id"]},
    )
    return await subscription_view(session, user_id)
