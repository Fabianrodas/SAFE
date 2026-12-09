"""Subscription checkout, payment history and the local-only mock webhook."""

from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import NotFoundError, ServiceUnavailableError, UnprocessableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.billing.payment_checkout import (
    apply_mock_webhook,
    list_user_payments,
    payment_type,
    require_valid_mock_signature,
    start_checkout,
)
from app.modules.billing.payment_gateway import mock_payments_enabled
from app.modules.billing.response_schemas import PaymentHistoryResponse, PaymentWebhookResponse
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.marketplace.payments import (
    apply_marketplace_mock_webhook,
    marketplace_mock_checkout_enabled,
    simulate_marketplace_payment_event,
)
from app.modules.marketplace.schemas import (
    MarketplacePaymentEventRequest,
    MarketplacePaymentStatusResponse,
)

router = APIRouter(tags=["payments"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plan_code: str = Field(min_length=2, max_length=50)


class MockWebhookEvent(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    event_id: str = Field(min_length=8, max_length=120, pattern=r"^[A-Za-z0-9._:-]+$")
    type: Literal["payment.succeeded", "payment.failed"]
    payment_id: UUID
    amount: Decimal = Field(gt=0, max_digits=18, decimal_places=2)
    currency: Literal["USD"]


@router.get(
    "/me/payments",
    response_model=list[PaymentHistoryResponse],
    summary="Consultar el historial propio de pagos",
)
async def get_my_payments(uow: Uow, authenticated: CurrentSession) -> list[dict[str, object]]:
    return await list_user_payments(uow.session, authenticated.user_id)


@router.post(
    "/me/subscription/checkout-intents",
    status_code=status.HTTP_201_CREATED,
    response_model=PaymentHistoryResponse,
    summary="Crear un intento de renovación idempotente",
)
async def post_checkout_intent(
    payload: CheckoutRequest,
    request: Request,
    response: Response,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key", min_length=16, max_length=120)],
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    if not mock_payments_enabled(
        request.app.state.settings.environment, request.app.state.settings.payment_provider
    ):
        raise ServiceUnavailableError(
            "PAYMENT_PROVIDER_NOT_CONFIGURED", "El proveedor de pago todavía no está habilitado."
        )
    payment, created = await start_checkout(
        uow.session, authenticated.user_id, idempotency_key, payload.plan_code
    )
    await uow.commit()
    if not created:
        response.status_code = status.HTTP_200_OK
    return payment


@router.post(
    "/me/mock-marketplace-payments/{payment_id}/events",
    response_model=MarketplacePaymentStatusResponse,
    summary="Simular un resultado de pago Marketplace en desarrollo",
)
async def post_mock_marketplace_payment_event(
    payment_id: UUID,
    payload: MarketplacePaymentEventRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> MarketplacePaymentStatusResponse:
    if not marketplace_mock_checkout_enabled(
        request.app.state.settings.environment, request.app.state.settings.payment_provider
    ):
        raise NotFoundError("PAYMENT_PROVIDER_NOT_FOUND", "No encontramos ese proveedor de pagos.")
    payment_status = await simulate_marketplace_payment_event(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        payment_id=payment_id,
        event_type=payload.type,
        gateway=request.app.state.payment_gateway,
    )
    await uow.commit()
    return payment_status


@router.post(
    "/webhooks/payments/{provider}",
    response_model=PaymentWebhookResponse,
    summary="Aplicar evento de pago firmado",
)
async def post_payment_webhook(
    provider: str,
    request: Request,
    uow: Uow,
    signature: Annotated[str | None, Header(alias="X-SAFE-Mock-Signature")] = None,
) -> dict[str, bool]:
    if provider != "SAFE_MOCK" or not mock_payments_enabled(
        request.app.state.settings.environment, request.app.state.settings.payment_provider
    ):
        raise NotFoundError("PAYMENT_PROVIDER_NOT_FOUND", "No encontramos ese proveedor de pagos.")
    body = await request.body()
    if not body or len(body) > 16_384:
        raise UnprocessableError("PAYMENT_EVENT_INVALID", "El evento de pago no es válido.")
    gateway = request.app.state.payment_gateway
    require_valid_mock_signature(gateway, body, signature)
    try:
        event = MockWebhookEvent.model_validate_json(body)
    except ValidationError as error:
        raise UnprocessableError(
            "PAYMENT_EVENT_INVALID", "El evento de pago no es válido."
        ) from error
    apply = (
        apply_marketplace_mock_webhook
        if await payment_type(uow.session, event.payment_id) == "CONTACTO_PROFESIONAL"
        else apply_mock_webhook
    )
    duplicate = await apply(
        uow.session,
        event_id=event.event_id,
        event_type=event.type,
        payment_id=event.payment_id,
        amount=event.amount,
        currency=event.currency,
        raw_body=body,
    )
    await uow.commit()
    return {"accepted": True, "duplicate": duplicate}
