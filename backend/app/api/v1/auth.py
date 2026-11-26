"""Endpoints públicos de identidad."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.core.csrf import issue_csrf_cookie, require_csrf_token
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    ServiceUnavailableError,
    UnauthenticatedError,
    error_response,
)
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.activation import activate_collaborator_account
from app.modules.identity.company_onboarding import (
    complete_company_tour,
    get_company_onboarding,
    simulate_company_checkout,
)
from app.modules.identity.email import EmailAdapter
from app.modules.identity.login_throttle import LoginThrottle, account_key, ip_key
from app.modules.identity.recovery import issue_password_reset, reset_password
from app.modules.identity.registration import (
    is_duplicate_email_violation,
    register_company_user,
)
from app.modules.identity.schemas import (
    ActivateCollaboratorRequest,
    CompanyOnboardingCheckoutRequest,
    CompanyOnboardingResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LoginResponse,
    MeResponse,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    SessionUserResponse,
    VerifyEmailRequest,
    VerifyEmailResponse,
)
from app.modules.identity.sessions import (
    AuthenticatedSession,
    current_user,
    get_authenticated_session,
    record_failed_login,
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
    authenticated = await require_authenticated_session(request, uow)
    row = (
        await uow.session.execute(
            text(
                "SELECT r.codigo,u.mfa_habilitado FROM public.sesion_usuario s "
                "JOIN public.usuario u ON u.usuario_id=s.usuario_id "
                "JOIN public.rol r ON r.rol_id=u.rol_id AND r.activo "
                "WHERE s.sesion_id=:session_id AND s.usuario_id=:user_id "
                "AND s.revocada=false AND s.fecha_cierre IS NULL AND s.fecha_expiracion>now() "
                "AND u.estado='ACTIVO' AND u.deleted_at IS NULL AND u.correo_verificado=true"
            ),
            {"session_id": authenticated.session_id, "user_id": authenticated.user_id},
        )
    ).one_or_none()
    if row is None:
        raise UnauthenticatedError("UNAUTHENTICATED", "Inicia sesion para continuar.")
    if row[0] == "ADMIN" and not row[1]:
        raise ForbiddenError(
            "ADMIN_MFA_REQUIRED", "Activa MFA para acceder a las funciones de tu cuenta."
        )
    return authenticated


async def require_authenticated_session(request: Request, uow: Uow) -> AuthenticatedSession:
    """Require a valid session without blocking the ADMIN's own MFA enrollment flow."""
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


@router.post(
    "/password/forgot",
    response_model=ForgotPasswordResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Solicitar un enlace de recuperacion de contrasena",
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    uow: Uow,
    _csrf: CsrfProtected,
) -> ForgotPasswordResponse:
    adapter: EmailAdapter | None = getattr(request.app.state, "email_adapter", None)
    if adapter is None:
        raise ServiceUnavailableError(
            "EMAIL_DELIVERY_NOT_CONFIGURED", "El envio de correo no esta configurado."
        )

    issued = await issue_password_reset(
        uow.session,
        str(payload.correo),
        ttl_minutes=request.app.state.settings.password_reset_ttl_minutes,
    )
    if issued is not None:
        email, token = issued
        await adapter.send_password_reset(email=email, token=token)
    await uow.commit()
    return ForgotPasswordResponse(accepted=True)


@router.post(
    "/password/reset",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Restablecer contrasena mediante token de un solo uso",
)
async def reset_password_endpoint(
    payload: ResetPasswordRequest,
    uow: Uow,
    _csrf: CsrfProtected,
) -> Response:
    await reset_password(uow.session, payload)
    await uow.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/activate-collaborator",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Activar cuenta Colaborador con enlace de un solo uso",
)
async def activate_collaborator_endpoint(
    payload: ActivateCollaboratorRequest,
    uow: Uow,
    _csrf: CsrfProtected,
) -> Response:
    await activate_collaborator_account(
        uow.session,
        token=payload.token.get_secret_value(),
        password=payload.password.get_secret_value(),
    )
    await uow.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/login", response_model=LoginResponse, summary="Iniciar sesión")
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    uow: Uow,
    _csrf: CsrfProtected,
) -> LoginResponse:
    settings = request.app.state.settings
    throttle: LoginThrottle = request.app.state.login_throttle
    keys = (
        account_key(str(payload.correo)),
        ip_key(request.client.host if request.client else None),
    )
    wait = throttle.retry_after(*keys)
    if wait is not None:
        # Mismo trato para cuentas existentes e inexistentes: no revela registros.
        limited = error_response(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "LOGIN_RATE_LIMITED",
            "Demasiados intentos de inicio de sesión. Espera unos minutos e intenta de nuevo.",
        )
        limited.headers["Retry-After"] = str(wait)
        return limited  # type: ignore[return-value]
    try:
        raw_session, user = await login_user(uow.session, payload, request, settings)
    except UnauthenticatedError as exc:
        if exc.code in {"INVALID_CREDENTIALS", "MFA_INVALID_CODE"}:
            throttle.register_failure(*keys)
            # The attempted login must survive the rejected login transaction.
            # Roll back first so trial/session/MFA writes cannot commit on failure.
            await uow.rollback()
            await record_failed_login(uow.session, request)
            await uow.commit()
        raise
    await uow.commit()
    throttle.reset(keys[0])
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
    authenticated: Annotated[AuthenticatedSession, Depends(require_authenticated_session)],
) -> MeResponse:
    user: SessionUserResponse = await current_user(uow.session, authenticated)
    return MeResponse(user=user)


@router.get(
    "/onboarding",
    response_model=CompanyOnboardingResponse,
    summary="Consultar el avance del onboarding de Empresa",
)
async def company_onboarding(
    uow: Uow,
    authenticated: Annotated[AuthenticatedSession, Depends(require_current_session)],
) -> CompanyOnboardingResponse:
    result = await get_company_onboarding(uow.session, authenticated.user_id)
    return CompanyOnboardingResponse(**result)


@router.post(
    "/onboarding/tour-complete",
    response_model=CompanyOnboardingResponse,
    summary="Completar el recorrido inicial de Empresa",
)
async def company_onboarding_tour_complete(
    uow: Uow,
    authenticated: Annotated[AuthenticatedSession, Depends(require_current_session)],
    _csrf: CsrfProtected,
) -> CompanyOnboardingResponse:
    result = await complete_company_tour(uow.session, authenticated.user_id)
    await uow.commit()
    return CompanyOnboardingResponse(**result)


@router.post(
    "/onboarding/mock-checkout",
    response_model=CompanyOnboardingResponse,
    summary="Completar una compra de plan de prueba sin cobro",
)
async def company_onboarding_mock_checkout(
    payload: CompanyOnboardingCheckoutRequest,
    uow: Uow,
    authenticated: Annotated[AuthenticatedSession, Depends(require_current_session)],
    _csrf: CsrfProtected,
) -> CompanyOnboardingResponse:
    result = await simulate_company_checkout(
        uow.session, authenticated.user_id, payload.plan_code
    )
    await uow.commit()
    return CompanyOnboardingResponse(**result)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Cerrar la sesión actual")
async def logout(
    request: Request,
    response: Response,
    uow: Uow,
    authenticated: Annotated[AuthenticatedSession, Depends(require_authenticated_session)],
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
