"""Endpoints públicos de identidad."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.exc import IntegrityError

from app.core.csrf import issue_csrf_cookie, require_csrf_token
from app.core.errors import ConflictError, ServiceUnavailableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.email import EmailAdapter
from app.modules.identity.registration import (
    is_duplicate_email_violation,
    register_company_user,
)
from app.modules.identity.schemas import (
    LoginRequest,
    LoginResponse,
    MeResponse,
    RegisterRequest,
    RegisterResponse,
    SessionUserResponse,
    VerifyEmailRequest,
    VerifyEmailResponse,
)
from app.modules.identity.sessions import (
    AuthenticatedSession,
    current_user,
    get_authenticated_session,
)
from app.modules.identity.sessions import (
    login as login_user,
)
from app.modules.identity.sessions import (
    logout as logout_user,
)
from app.modules.identity.verification import verify_email

router = APIRouter(prefix="/auth", tags=["identity"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


async def require_current_session(request: Request, uow: Uow) -> AuthenticatedSession:
    return await get_authenticated_session(uow.session, request, request.app.state.settings)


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


@router.post("/login", response_model=LoginResponse, summary="Iniciar sesión")
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    uow: Uow,
    _csrf: CsrfProtected,
) -> LoginResponse:
    settings = request.app.state.settings
    raw_session, user = await login_user(uow.session, payload, request, settings)
    await uow.commit()
    response.set_cookie(
        settings.session_cookie_name,
        raw_session,
        max_age=settings.remember_session_days * 24 * 60 * 60 if payload.recordarme else None,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    issue_csrf_cookie(response, settings)
    return LoginResponse(user=user)


@router.get("/me", response_model=MeResponse, summary="Restaurar la identidad de la sesión")
async def me(
    request: Request,
    uow: Uow,
    authenticated: Annotated[AuthenticatedSession, Depends(require_current_session)],
) -> MeResponse:
    user: SessionUserResponse = await current_user(uow.session, authenticated.user_id)
    return MeResponse(user=user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Cerrar la sesión actual")
async def logout(
    request: Request,
    response: Response,
    uow: Uow,
    authenticated: Annotated[AuthenticatedSession, Depends(require_current_session)],
    _csrf: CsrfProtected,
) -> Response:
    await logout_user(uow.session, authenticated)
    await uow.commit()
    settings = request.app.state.settings
    response.delete_cookie(
        settings.session_cookie_name,
        path="/",
        secure=settings.cookie_secure,
        httponly=True,
        samesite=settings.cookie_samesite,
    )
    response.delete_cookie(
        settings.csrf_cookie_name,
        path="/",
        secure=settings.cookie_secure,
        httponly=False,
        samesite=settings.cookie_samesite,
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
