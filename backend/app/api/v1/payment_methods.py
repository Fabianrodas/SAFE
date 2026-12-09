"""Authenticated, tokenized payment-method endpoints."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import ServiceUnavailableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.billing.payment_gateway import mock_payments_enabled
from app.modules.billing.payment_methods import (
    add_payment_method,
    delete_payment_method,
    list_payment_methods,
    set_default_payment_method,
    update_payment_method_expiration,
)
from app.modules.billing.response_schemas import PaymentMethodResponse
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/me/payment-methods", tags=["payment-methods"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class AddPaymentMethodRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pan: SecretStr
    cvc: SecretStr
    mes_expiracion: int = Field(ge=1, le=12)
    anio_expiracion: int = Field(ge=2000, le=2200)
    tipo: Literal["Tarjeta de crédito", "Tarjeta de débito"]


class ExpirationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mes_expiracion: int = Field(ge=1, le=12)
    anio_expiracion: int = Field(ge=2000, le=2200)


def _require_mock_provider(request: Request) -> None:
    settings = request.app.state.settings
    if not mock_payments_enabled(settings.environment, settings.payment_provider):
        raise ServiceUnavailableError(
            "PAYMENT_PROVIDER_NOT_CONFIGURED",
            "El registro de tarjetas todavía no está habilitado para este proveedor.",
        )


@router.get(
    "", response_model=list[PaymentMethodResponse], summary="Consultar métodos de pago propios"
)
async def get_payment_methods(uow: Uow, authenticated: CurrentSession) -> list[dict[str, object]]:
    return await list_payment_methods(uow.session, authenticated.user_id)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=list[PaymentMethodResponse],
    summary="Tokenizar y guardar un método de pago",
)
async def post_payment_method(
    payload: AddPaymentMethodRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> list[dict[str, object]]:
    _require_mock_provider(request)
    result = await add_payment_method(
        uow.session,
        authenticated.user_id,
        request.app.state.payment_gateway,
        pan=payload.pan.get_secret_value(),
        cvc=payload.cvc.get_secret_value(),
        month=payload.mes_expiracion,
        year=payload.anio_expiracion,
        method_type=payload.tipo,
    )
    await uow.commit()
    return result


@router.patch(
    "/{method_id}/default",
    response_model=list[PaymentMethodResponse],
    summary="Seleccionar método de pago predeterminado",
)
async def patch_default_payment_method(
    method_id: UUID,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> list[dict[str, object]]:
    _require_mock_provider(request)
    result = await set_default_payment_method(uow.session, authenticated.user_id, method_id)
    await uow.commit()
    return result


@router.patch(
    "/{method_id}/expiration",
    response_model=list[PaymentMethodResponse],
    summary="Actualizar expiración del método de pago",
)
async def patch_payment_method_expiration(
    method_id: UUID,
    payload: ExpirationRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> list[dict[str, object]]:
    _require_mock_provider(request)
    result = await update_payment_method_expiration(
        uow.session,
        authenticated.user_id,
        method_id,
        payload.mes_expiracion,
        payload.anio_expiracion,
    )
    await uow.commit()
    return result


@router.delete(
    "/{method_id}", response_model=list[PaymentMethodResponse], summary="Eliminar un método de pago"
)
async def delete_owned_payment_method(
    method_id: UUID,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> list[dict[str, object]]:
    _require_mock_provider(request)
    result = await delete_payment_method(uow.session, authenticated.user_id, method_id)
    await uow.commit()
    return result
