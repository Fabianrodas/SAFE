"""Endpoints de autorización y verificación reforzada para la propia sesión ADMIN."""

from collections.abc import Callable
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from app.api.v1.auth import require_current_session
from app.core.authorization import AdminAccess, require_admin_permissions
from app.core.csrf import require_csrf_token
from app.core.errors import ForbiddenError, RateLimitedError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.admin_authorization import (
    load_admin_access,
    perform_admin_step_up,
    read_admin_authorization,
)
from app.modules.identity.schemas import MfaCodeRequest
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/admin", tags=["admin"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class AdminAuthorizationResponse(BaseModel):
    permissions: list[str]
    step_up_valid_until: datetime | None


async def current_admin_access(uow: Uow, authenticated: CurrentSession) -> AdminAccess:
    return await load_admin_access(uow.session, authenticated)


def require_admin_permission(code: str, *, step_up: bool = False) -> Callable[..., Any]:
    """Dependency para permisos exactos cargados de DB en cada request."""

    async def dependency(
        access: Annotated[AdminAccess, Depends(current_admin_access)],
    ) -> AdminAccess:
        require_admin_permissions(access, {code}, step_up=step_up)
        return access

    return dependency


AdminAccessRequired = Annotated[AdminAccess, Depends(require_admin_permission("ADMIN_ACCESS"))]


@router.get("/me/authorization", response_model=AdminAuthorizationResponse)
async def get_my_admin_authorization(
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminAccessRequired,
) -> AdminAuthorizationResponse:
    authorization = await read_admin_authorization(uow.session, authenticated)
    return AdminAuthorizationResponse(
        permissions=list(authorization.permissions),
        step_up_valid_until=authorization.step_up_valid_until,
    )


@router.post("/step-up", response_model=AdminAuthorizationResponse)
async def admin_step_up(
    payload: MfaCodeRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminAccessRequired,
    _csrf: CsrfProtected,
) -> AdminAuthorizationResponse:
    try:
        await perform_admin_step_up(
            uow.session,
            authenticated,
            payload.code,
            request.app.state.settings,
        )
    except (ForbiddenError, RateLimitedError) as exc:
        if exc.code in {"ADMIN_STEP_UP_INVALID", "ADMIN_STEP_UP_LOCKED"}:
            await uow.commit()
        raise
    await uow.commit()
    authorization = await read_admin_authorization(uow.session, authenticated)
    return AdminAuthorizationResponse(
        permissions=list(authorization.permissions),
        step_up_valid_until=authorization.step_up_valid_until,
    )
