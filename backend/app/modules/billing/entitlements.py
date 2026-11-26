"""Resolución centralizada de acceso y límites del plan vigente."""

from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError


async def _access_for_plan(
    session: AsyncSession, plan: Any, subscription_state: str
) -> dict[str, object]:
    modules = list(
        (
            await session.scalars(
                text(
                    "SELECT m.codigo FROM public.plan_modulo pm "
                    "JOIN public.modulo m USING(modulo_id) "
                    "WHERE pm.plan_id=:id AND pm.habilitado AND m.activo ORDER BY m.codigo"
                ),
                {"id": plan["plan_id"]},
            )
        ).all()
    )
    limit_rows = (
        await session.execute(
            text(
                "SELECT tipo_limite,valor_limite FROM public.plan_limite "
                "WHERE plan_id=:id AND activo"
            ),
            {"id": plan["plan_id"]},
        )
    ).all()
    limits: dict[str, int] = {str(row[0]): int(row[1]) for row in limit_rows}
    return {
        "has_entitlements": True,
        "subscription_state": subscription_state,
        "plan": {
            "codigo": plan["codigo"],
            "nombre": plan["nombre"],
            "precio_mensual": str(plan["precio_mensual"]),
            "moneda": plan["moneda"].strip(),
            "dias_prueba": plan["dias_prueba"],
        },
        "modules": modules,
        "limits": limits,
    }


async def get_entitlements(session: AsyncSession, user_id: UUID) -> dict[str, object]:
    demo_plan = (
        (
            await session.execute(
                text(
                    "SELECT p.plan_id,p.codigo,p.nombre,p.precio_mensual,p.moneda,p.dias_prueba "
                    "FROM public.onboarding_empresa o CROSS JOIN public.plan p "
                    "WHERE o.usuario_id=:user_id AND o.pago_simulado_en IS NOT NULL "
                    "AND p.codigo='CORPORATIVO' AND p.activo"
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if demo_plan is not None:
        return await _access_for_plan(session, demo_plan, "ACTIVA")

    subscription = (
        (
            await session.execute(
                text(
                    "SELECT s.estado, s.fecha_inicio, s.fecha_fin, p.plan_id, p.codigo, p.nombre, "
                    "p.precio_mensual, p.moneda, p.dias_prueba FROM public.suscripcion s "
                    "JOIN public.plan p ON p.plan_id=s.plan_id WHERE s.usuario_id=:user_id "
                    "AND s.estado IN ('ACTIVA','PRUEBA','CANCELADA') "
                    "AND s.fecha_inicio<=CURRENT_DATE "
                    "AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE) "
                    "AND (s.estado<>'CANCELADA' OR s.fecha_fin IS NOT NULL) "
                    "ORDER BY s.fecha_inicio DESC,s.created_at DESC LIMIT 1"
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if subscription is None or not await session.scalar(
        text("SELECT activo FROM public.plan WHERE plan_id=:id"), {"id": subscription["plan_id"]}
    ):
        return {
            "has_entitlements": False,
            "subscription_state": None if subscription is None else subscription["estado"],
            "plan": None,
            "modules": [],
            "limits": {},
        }
    return await _access_for_plan(session, subscription, subscription["estado"])


async def require_plan(session: AsyncSession, user_id: UUID) -> dict[str, Any]:
    access = await get_entitlements(session, user_id)
    if not access["has_entitlements"]:
        raise ConflictError(
            "PLAN_NOT_AVAILABLE", "No hay un plan vigente disponible para esta cuenta."
        )
    return access


async def enforce_limit(session: AsyncSession, user_id: UUID, limit: str, current: int) -> None:
    access = await require_plan(session, user_id)
    value = access["limits"].get(limit)
    if value is None or current >= value:
        raise ConflictError("PLAN_LIMIT_REACHED", "El límite de tu plan ya fue alcanzado.")
