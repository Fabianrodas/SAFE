"""Authenticated subscription lifecycle endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.billing.response_schemas import SubscriptionResponse
from app.modules.billing.subscriptions import (
    cancel_scheduled_plan_change,
    cancel_subscription,
    schedule_plan_change,
    set_auto_renewal,
    subscription_view,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/me/subscription", tags=["subscriptions"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class RenewalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool


class CancelSubscriptionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str | None = Field(default=None, max_length=500)


class ChangePlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plan_code: str = Field(min_length=2, max_length=50)


@router.get("", response_model=SubscriptionResponse, summary="Consultar la suscripción actual")
async def get_my_subscription(uow: Uow, authenticated: CurrentSession) -> dict[str, object]:
    result = await subscription_view(uow.session, authenticated.user_id)
    await uow.commit()
    return result


@router.patch(
    "/renewal", response_model=SubscriptionResponse, summary="Configurar renovación automática"
)
async def patch_renewal(
    payload: RenewalRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await set_auto_renewal(uow.session, authenticated.user_id, payload.enabled)
    await uow.commit()
    return result


@router.post(
    "/cancel", response_model=SubscriptionResponse, summary="Cancelar al final del periodo vigente"
)
async def post_cancel_subscription(
    payload: CancelSubscriptionRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await cancel_subscription(uow.session, authenticated.user_id, payload.reason)
    await uow.commit()
    return result


@router.post(
    "/change-plan",
    response_model=SubscriptionResponse,
    summary="Programar un cambio para el siguiente ciclo",
)
async def post_change_plan(
    payload: ChangePlanRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await schedule_plan_change(uow.session, authenticated.user_id, payload.plan_code)
    await uow.commit()
    return result


@router.delete(
    "/change-plan",
    response_model=SubscriptionResponse,
    summary="Deshacer el cambio de plan programado",
)
async def delete_scheduled_plan_change(
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await cancel_scheduled_plan_change(uow.session, authenticated.user_id)
    await uow.commit()
    return result
