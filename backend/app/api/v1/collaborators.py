"""Endpoints privados de autoservicio para perfiles de colaboradores."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.periods import Vista
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.collaborators.dashboard import get_own_collaborator_dashboard
from app.modules.collaborators.dashboard_schemas import CollaboratorDashboardResponse
from app.modules.collaborators.profile import (
    get_own_collaborator_profile,
    own_collaborator_id,
    update_own_collaborator_profile,
)
from app.modules.collaborators.request_schemas import (
    CollaboratorRequest,
    CollaboratorRequestAcceptRequest,
    CollaboratorRequestCancelRequest,
    CollaboratorRequestRejectRequest,
    CollaboratorRequestsResponse,
    CollaboratorRequestState,
)
from app.modules.collaborators.requests import get_own_request, list_own_requests
from app.modules.collaborators.responses import (
    accept_own_request,
    cancel_own_appointment,
    complete_own_request,
    reject_own_request,
)
from app.modules.collaborators.schemas import (
    CollaboratorProfilePatchRequest,
    CollaboratorProfileResponse,
)
from app.modules.collaborators.service_schemas import (
    ServiceCreateRequest,
    ServicePatchRequest,
    ServiceResponse,
    ServicesPageResponse,
)
from app.modules.collaborators.services import (
    create_own_service,
    list_own_services,
    update_own_service,
)
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.marketplace.rescheduling import (
    create_reschedule_proposal,
    decide_reschedule_proposal,
    withdraw_reschedule_proposal,
)
from app.modules.marketplace.schemas import (
    MarketplaceRescheduleDecisionRequest,
    MarketplaceRescheduleProposal,
    MarketplaceRescheduleProposalRequest,
)
from app.modules.notifications.collaborator import (
    get_own_notification_preferences,
    list_own_notifications,
    mark_own_notification_read,
    update_own_notification_preference,
)
from app.modules.notifications.collaborator_schemas import (
    CollaboratorNotificationCategory,
    CollaboratorNotificationPreference,
    CollaboratorNotificationPreferencePatch,
    CollaboratorNotificationPreferencesResponse,
    CollaboratorNotificationReadResponse,
    CollaboratorNotificationsResponse,
)
from app.modules.tutorials.catalog import list_collaborator_tutorials
from app.modules.tutorials.schemas import TutorialResponse

router = APIRouter(prefix="/collaborators", tags=["collaborators"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get("/me/tutorials", response_model=list[TutorialResponse])
async def get_my_tutorials(uow: Uow, authenticated: CurrentSession) -> list[dict[str, object]]:
    return await list_collaborator_tutorials(uow.session, authenticated.user_id)


@router.get("/me/dashboard", response_model=CollaboratorDashboardResponse)
async def get_my_dashboard(
    uow: Uow, authenticated: CurrentSession, vista: Vista = "MES"
) -> CollaboratorDashboardResponse:
    return await get_own_collaborator_dashboard(uow.session, authenticated.user_id, vista)


@router.get("/me/profile", response_model=CollaboratorProfileResponse)
async def get_my_profile(uow: Uow, authenticated: CurrentSession) -> CollaboratorProfileResponse:
    return await get_own_collaborator_profile(uow.session, authenticated.user_id)


@router.get(
    "/me/notification-preferences", response_model=CollaboratorNotificationPreferencesResponse
)
async def get_my_notification_preferences(
    uow: Uow, authenticated: CurrentSession
) -> CollaboratorNotificationPreferencesResponse:
    return await get_own_notification_preferences(
        uow.session, await own_collaborator_id(uow.session, authenticated.user_id)
    )


@router.patch(
    "/me/notification-preferences/{category}",
    response_model=CollaboratorNotificationPreference,
)
async def patch_my_notification_preference(
    category: CollaboratorNotificationCategory,
    payload: CollaboratorNotificationPreferencePatch,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CollaboratorNotificationPreference:
    preference = await update_own_notification_preference(
        uow.session,
        await own_collaborator_id(uow.session, authenticated.user_id),
        category,
        payload,
    )
    await uow.commit()
    return preference


@router.get("/me/notifications", response_model=CollaboratorNotificationsResponse)
async def get_my_notifications(
    uow: Uow,
    authenticated: CurrentSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
) -> CollaboratorNotificationsResponse:
    return await list_own_notifications(
        uow.session, await own_collaborator_id(uow.session, authenticated.user_id), limit, cursor
    )


@router.patch(
    "/me/notifications/{notification_id}/read",
    response_model=CollaboratorNotificationReadResponse,
)
async def patch_my_notification_read(
    notification_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CollaboratorNotificationReadResponse:
    result = await mark_own_notification_read(
        uow.session, await own_collaborator_id(uow.session, authenticated.user_id), notification_id
    )
    await uow.commit()
    return result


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


@router.get("/me/services", response_model=ServicesPageResponse)
async def get_my_services(
    uow: Uow,
    authenticated: CurrentSession,
    page: Annotated[int, Query(ge=1, le=10000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 100,
    active_only: bool = False,
) -> ServicesPageResponse:
    return await list_own_services(
        uow.session, authenticated.user_id, page=page, page_size=page_size, active_only=active_only
    )


@router.get("/me/requests", response_model=CollaboratorRequestsResponse)
async def get_my_requests(
    uow: Uow,
    authenticated: CurrentSession,
    estado: Annotated[CollaboratorRequestState | None, Query()] = None,
    page: Annotated[int, Query(ge=1, le=100000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
) -> CollaboratorRequestsResponse:
    return await list_own_requests(
        uow.session,
        authenticated.user_id,
        state=estado,
        page=page,
        page_size=page_size,
    )


@router.get("/me/requests/{request_id}", response_model=CollaboratorRequest)
async def get_my_request_detail(
    request_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> CollaboratorRequest:
    return await get_own_request(uow.session, authenticated.user_id, request_id)


@router.post("/me/requests/{request_id}/accept", response_model=CollaboratorRequest)
async def post_my_request_accept(
    request_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
    _payload: CollaboratorRequestAcceptRequest | None = None,
) -> CollaboratorRequest:
    request = await accept_own_request(
        uow.session,
        user_id=authenticated.user_id,
        request_id=request_id,
        meeting_link=None if _payload is None else _payload.enlace_reunion,
        meeting_location=None if _payload is None else _payload.ubicacion,
    )
    await uow.commit()
    return request


@router.post("/me/requests/{request_id}/reject", response_model=CollaboratorRequest)
async def post_my_request_reject(
    request_id: UUID,
    payload: CollaboratorRequestRejectRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CollaboratorRequest:
    decision = await reject_own_request(
        uow.session,
        user_id=authenticated.user_id,
        request_id=request_id,
        payload=payload,
        environment=request.app.state.settings.environment,
    )
    await uow.commit()
    return decision


@router.post("/me/requests/{request_id}/complete", response_model=CollaboratorRequest)
async def post_my_request_complete(
    request_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CollaboratorRequest:
    decision = await complete_own_request(
        uow.session,
        user_id=authenticated.user_id,
        request_id=request_id,
    )
    await uow.commit()
    return decision


@router.post("/me/requests/{request_id}/cancel", response_model=CollaboratorRequest)
async def post_my_request_cancel(
    request_id: UUID,
    payload: CollaboratorRequestCancelRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CollaboratorRequest:
    decision = await cancel_own_appointment(
        uow.session,
        user_id=authenticated.user_id,
        request_id=request_id,
        payload=payload,
    )
    await uow.commit()
    return decision


@router.post(
    "/me/requests/{request_id}/reschedule",
    response_model=MarketplaceRescheduleProposal,
    status_code=201,
)
async def post_my_reschedule_proposal(
    request_id: UUID,
    payload: MarketplaceRescheduleProposalRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> MarketplaceRescheduleProposal:
    proposal = await create_reschedule_proposal(
        uow.session,
        user_id=authenticated.user_id,
        session_id=None,
        request_id=request_id,
        party="COLABORADOR",
        collaborator_id=await own_collaborator_id(uow.session, authenticated.user_id),
        payload=payload,
    )
    await uow.commit()
    return proposal


@router.post(
    "/me/requests/{request_id}/reschedule/{proposal_id}/respond",
    response_model=MarketplaceRescheduleProposal,
)
async def post_my_reschedule_response(
    request_id: UUID,
    proposal_id: UUID,
    payload: MarketplaceRescheduleDecisionRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> MarketplaceRescheduleProposal:
    proposal = await decide_reschedule_proposal(
        uow.session,
        user_id=authenticated.user_id,
        session_id=None,
        request_id=request_id,
        proposal_id=proposal_id,
        party="COLABORADOR",
        collaborator_id=await own_collaborator_id(uow.session, authenticated.user_id),
        payload=payload,
    )
    await uow.commit()
    return proposal


@router.post(
    "/me/requests/{request_id}/reschedule/{proposal_id}/withdraw",
    response_model=MarketplaceRescheduleProposal,
)
async def post_my_reschedule_withdrawal(
    request_id: UUID,
    proposal_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> MarketplaceRescheduleProposal:
    proposal = await withdraw_reschedule_proposal(
        uow.session,
        user_id=authenticated.user_id,
        session_id=None,
        request_id=request_id,
        proposal_id=proposal_id,
        party="COLABORADOR",
        collaborator_id=await own_collaborator_id(uow.session, authenticated.user_id),
    )
    await uow.commit()
    return proposal


@router.post("/me/services", response_model=ServiceResponse, status_code=201)
async def post_my_service(
    payload: ServiceCreateRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
    request_id: Annotated[UUID, Header(alias="Idempotency-Key")],
) -> ServiceResponse:
    service = await create_own_service(uow.session, authenticated.user_id, request_id, payload)
    await uow.commit()
    return service


@router.patch("/me/services/{service_id}", response_model=ServiceResponse)
async def patch_my_service(
    service_id: UUID,
    payload: ServicePatchRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> ServiceResponse:
    service = await update_own_service(uow.session, authenticated.user_id, service_id, payload)
    await uow.commit()
    return service
