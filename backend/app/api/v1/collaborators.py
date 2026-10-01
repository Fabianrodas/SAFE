"""Endpoints privados de autoservicio para perfiles de colaboradores."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.collaborators.profile import (
    get_own_collaborator_profile,
    update_own_collaborator_profile,
)
from app.modules.collaborators.schemas import (
    CollaboratorProfilePatchRequest,
    CollaboratorProfileResponse,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/collaborators", tags=["collaborators"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get("/me/profile", response_model=CollaboratorProfileResponse)
async def get_my_profile(uow: Uow, authenticated: CurrentSession) -> CollaboratorProfileResponse:
    return await get_own_collaborator_profile(uow.session, authenticated.user_id)


@router.patch("/me/profile", response_model=CollaboratorProfileResponse)
async def patch_my_profile(
    payload: CollaboratorProfilePatchRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CollaboratorProfileResponse:
    profile = await update_own_collaborator_profile(uow.session, authenticated.user_id, payload)
    await uow.commit()
    return profile
