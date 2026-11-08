"""Endpoints autenticados para perfil, preferencias y MFA."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.api.v1.auth import require_authenticated_session, require_current_session
from app.core.audit import record_system_log
from app.core.csrf import require_csrf_token
from app.core.errors import ConflictError, ForbiddenError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.exports.account import build_account_export
from app.modules.identity.account import (
    disable_mfa,
    enable_mfa,
    read_account,
    read_preferences,
    setup_mfa,
    update_account,
    update_preferences,
)
from app.modules.identity.deletion_requests import (
    DeletionRequestCreate,
    DeletionRequestEnvelope,
    cancel_deletion_request,
    create_deletion_request,
    read_own_deletion_request,
)
from app.modules.identity.email import EmailAdapter
from app.modules.identity.recovery import change_password
from app.modules.identity.registration import is_duplicate_email_violation
from app.modules.identity.schemas import (
    AccountPatchRequest,
    AccountResponse,
    MfaCodeRequest,
    MfaDisableRequest,
    MfaSetupRequest,
    MfaSetupResponse,
    PasswordChangeRequest,
    PreferencesPatchRequest,
    PreferencesResponse,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/account", tags=["account"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
EnrollmentSession = Annotated[AuthenticatedSession, Depends(require_authenticated_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


async def require_admin_mfa_for_account(uow: Uow, authenticated: CurrentSession) -> None:
    row = (
        await uow.session.execute(
            text(
                "SELECT r.codigo,u.mfa_habilitado FROM public.usuario u "
                "JOIN public.rol r ON r.rol_id=u.rol_id WHERE u.usuario_id=:id"
            ),
            {"id": authenticated.user_id},
        )
    ).one_or_none()
    if row is not None and row[0] == "ADMIN" and not row[1]:
        raise ForbiddenError(
            "ADMIN_MFA_REQUIRED", "Activa MFA para acceder a las funciones de tu cuenta."
        )


AdminMfaReady = Annotated[None, Depends(require_admin_mfa_for_account)]


def _clear_auth_cookies(response: Response, request: Request) -> None:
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


@router.get("", response_model=AccountResponse)
async def get_account(
    uow: Uow, authenticated: CurrentSession, _mfa_ready: AdminMfaReady
) -> AccountResponse:
    return await read_account(uow.session, authenticated.user_id)


@router.patch("", response_model=AccountResponse)
async def patch_account(
    payload: AccountPatchRequest,
    request: Request,
    response: Response,
    uow: Uow,
    authenticated: CurrentSession,
    _mfa_ready: AdminMfaReady,
    _csrf: CsrfProtected,
) -> AccountResponse:
    adapter: EmailAdapter | None = getattr(request.app.state, "email_adapter", None)
    try:
        account, email_changed = await update_account(
            uow.session,
            authenticated.user_id,
            payload,
            settings=request.app.state.settings,
            email_adapter=adapter,
        )
        await uow.commit()
    except IntegrityError as exc:
        if is_duplicate_email_violation(exc):
            raise ConflictError(
                "EMAIL_ALREADY_REGISTERED", "Este correo ya esta registrado."
            ) from exc
        raise
    if email_changed:
        _clear_auth_cookies(response, request)
    return account


@router.post("/password/change", status_code=status.HTTP_204_NO_CONTENT)
async def password_change(
    payload: PasswordChangeRequest,
    request: Request,
    response: Response,
    uow: Uow,
    authenticated: CurrentSession,
    _mfa_ready: AdminMfaReady,
    _csrf: CsrfProtected,
) -> Response:
    await change_password(uow.session, authenticated.user_id, payload)
    await uow.commit()
    _clear_auth_cookies(response, request)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/preferences", response_model=PreferencesResponse)
async def get_preferences(
    uow: Uow, authenticated: CurrentSession, _mfa_ready: AdminMfaReady
) -> PreferencesResponse:
    result = await read_preferences(uow.session, authenticated.user_id)
    await uow.commit()
    return result


@router.patch("/preferences", response_model=PreferencesResponse)
async def patch_preferences(
    payload: PreferencesPatchRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _mfa_ready: AdminMfaReady,
    _csrf: CsrfProtected,
) -> PreferencesResponse:
    result = await update_preferences(uow.session, authenticated.user_id, payload)
    await uow.commit()
    return result


@router.post("/mfa/setup", response_model=MfaSetupResponse)
async def mfa_setup(
    payload: MfaSetupRequest,
    request: Request,
    uow: Uow,
    authenticated: EnrollmentSession,
    _csrf: CsrfProtected,
) -> MfaSetupResponse:
    result = await setup_mfa(
        uow.session, authenticated.user_id, payload, request.app.state.settings
    )
    await uow.commit()
    return result


@router.post("/mfa/enable", status_code=status.HTTP_204_NO_CONTENT)
async def mfa_enable(
    payload: MfaCodeRequest,
    request: Request,
    response: Response,
    uow: Uow,
    authenticated: EnrollmentSession,
    _csrf: CsrfProtected,
) -> Response:
    await enable_mfa(uow.session, authenticated.user_id, payload, request.app.state.settings)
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


@router.delete("/mfa", status_code=status.HTTP_204_NO_CONTENT)
async def mfa_disable(
    payload: MfaDisableRequest,
    request: Request,
    response: Response,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> Response:
    await disable_mfa(uow.session, authenticated.user_id, payload, request.app.state.settings)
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


@router.get("/deletion-request", response_model=DeletionRequestEnvelope)
async def get_deletion_request(uow: Uow, authenticated: CurrentSession) -> DeletionRequestEnvelope:
    """Última solicitud de eliminación del titular; `null` si nunca pidió una."""
    return await read_own_deletion_request(uow.session, authenticated.user_id)


@router.post(
    "/deletion-request",
    response_model=DeletionRequestEnvelope,
    status_code=status.HTTP_201_CREATED,
    responses={200: {"model": DeletionRequestEnvelope}},
)
async def post_deletion_request(
    payload: DeletionRequestCreate,
    response: Response,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> DeletionRequestEnvelope:
    """Registra una solicitud revisable. No borra datos ni cierra la sesión (D11)."""
    result, created = await create_deletion_request(uow.session, authenticated.user_id, payload)
    await uow.commit()
    response.status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
    return result


@router.post("/deletion-request/cancel", response_model=DeletionRequestEnvelope)
async def post_cancel_deletion_request(
    uow: Uow, authenticated: CurrentSession, _csrf: CsrfProtected
) -> DeletionRequestEnvelope:
    result = await cancel_deletion_request(uow.session, authenticated.user_id)
    await uow.commit()
    return result


@router.get(
    "/export",
    summary="Descargar la exportación JSON de los datos propios de la cuenta",
    response_class=Response,
    responses={
        200: {"content": {"application/json": {"schema": {"type": "object"}}}},
        401: {"description": "Sesión requerida"},
        403: {"description": "Las cuentas Admin no usan esta exportación"},
        413: {"description": "Se superó el límite del recurso"},
    },
)
async def download_account_export(
    request: Request, uow: Uow, authenticated: CurrentSession
) -> Response:
    content = await build_account_export(uow.session, authenticated.user_id)
    await record_system_log(
        uow.session,
        action="DATA_EXPORT",
        module="ACCOUNT_EXPORT",
        actor_id=authenticated.user_id,
        ip=request.client.host if request.client is not None else None,
    )
    await uow.commit()
    filename = f"safe-cuenta-{datetime.now(UTC).date().isoformat()}.json"
    return Response(
        content=content,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
