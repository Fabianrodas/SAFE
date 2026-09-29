"""Endpoints públicos de identidad."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.exc import IntegrityError

from app.core.errors import ConflictError, ServiceUnavailableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.email import EmailAdapter
from app.modules.identity.registration import (
    is_duplicate_email_violation,
    register_company_user,
)
from app.modules.identity.schemas import (
    RegisterRequest,
    RegisterResponse,
    VerifyEmailRequest,
    VerifyEmailResponse,
)
from app.modules.identity.verification import verify_email

router = APIRouter(prefix="/auth", tags=["identity"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una cuenta Empresa",
)
async def register(
    payload: RegisterRequest,
    request: Request,
    uow: Uow,
) -> RegisterResponse:
    client_ip = request.client.host if request.client is not None else None
    user_agent = request.headers.get("user-agent")
    adapter: EmailAdapter | None = getattr(request.app.state, "email_adapter", None)
    if adapter is None:
        raise ServiceUnavailableError(
            "EMAIL_DELIVERY_NOT_CONFIGURED", "El envío de correo no está configurado."
        )

    try:
        user_id, email, verification_token = await register_company_user(
            uow.session,
            payload,
            client_ip=client_ip,
            user_agent=user_agent,
            token_ttl_minutes=request.app.state.settings.email_verification_ttl_minutes,
        )
        await adapter.send_verification(email=email, token=verification_token)
        await uow.commit()
    except IntegrityError as exc:
        if is_duplicate_email_violation(exc):
            raise ConflictError(
                "EMAIL_ALREADY_REGISTERED", "Este correo ya está registrado."
            ) from exc
        raise

    return RegisterResponse(
        user_id=user_id,
        email=email,
        role="EMPRESA",
        email_verified=False,
    )


@router.post(
    "/verify-email",
    response_model=VerifyEmailResponse,
    summary="Verificar correo con un token de un solo uso",
)
async def verify_email_endpoint(payload: VerifyEmailRequest, uow: Uow) -> VerifyEmailResponse:
    await verify_email(uow.session, payload.token.get_secret_value())
    await uow.commit()
    return VerifyEmailResponse(email_verified=True)
