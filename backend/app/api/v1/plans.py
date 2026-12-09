"""Public plan catalog and authenticated plan entitlements."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import text

from app.api.v1.auth import require_current_session
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.billing.entitlements import get_entitlements
from app.modules.billing.response_schemas import EntitlementsResponse, PublicPlanResponse
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(tags=["plans"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]


@router.get(
    "/public/plans", response_model=list[PublicPlanResponse], summary="Consultar planes disponibles"
)
async def public_plans(uow: Uow) -> list[dict[str, object]]:
    plans = (
        (
            await uow.session.execute(
                text(
                    "SELECT plan_id,codigo,nombre,descripcion,precio_mensual,moneda,dias_prueba,"
                    "nivel_soporte,orden_visualizacion FROM public.plan "
                    "WHERE activo AND disponible_venta "
                    "ORDER BY orden_visualizacion,codigo"
                )
            )
        )
        .mappings()
        .all()
    )
    result = []
    for plan in plans:
        limit_rows = (
            await uow.session.execute(
                text(
                    "SELECT tipo_limite,valor_limite FROM public.plan_limite "
                    "WHERE plan_id=:id AND activo"
                ),
                {"id": plan["plan_id"]},
            )
        ).all()
        limits: dict[str, int] = {str(row[0]): int(row[1]) for row in limit_rows}
        modules = list(
            (
                await uow.session.scalars(
                    text(
                        "SELECT m.codigo FROM public.plan_modulo pm "
                        "JOIN public.modulo m USING(modulo_id) "
                        "WHERE pm.plan_id=:id AND pm.habilitado AND m.activo ORDER BY m.codigo"
                    ),
                    {"id": plan["plan_id"]},
                )
            ).all()
        )
        result.append(
            {
                "codigo": plan["codigo"],
                "nombre": plan["nombre"],
                "descripcion": plan["descripcion"],
                "precio_mensual": str(plan["precio_mensual"]),
                "moneda": plan["moneda"].strip(),
                "dias_prueba": plan["dias_prueba"],
                "nivel_soporte": plan["nivel_soporte"],
                "destacado": plan["codigo"] == "CRECIMIENTO",
                "limits": limits,
                "modules": modules,
            }
        )
    return result


@router.get(
    "/me/entitlements",
    response_model=EntitlementsResponse,
    summary="Consultar permisos del plan vigente",
)
async def my_entitlements(uow: Uow, authenticated: CurrentSession) -> dict[str, object]:
    return await get_entitlements(uow.session, authenticated.user_id)
