"""Authenticated inbox and idempotent tax reminder processing."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.notifications.schemas import (
    MarkNotificationReadResponse,
    NotificationListResponse,
    ProcessRemindersResponse,
)
from app.modules.notifications.service import (
    ecuador_today,
    list_notifications,
    mark_notification_read,
    process_reminders,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get("", response_model=NotificationListResponse)
async def get_notifications(
    uow: Uow,
    authenticated: CurrentSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
) -> NotificationListResponse:
    return await list_notifications(uow.session, authenticated.user_id, limit, cursor)


@router.patch("/{notification_id}/read", response_model=MarkNotificationReadResponse)
async def patch_notification_read(
    notification_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> MarkNotificationReadResponse:
    result = await mark_notification_read(uow.session, authenticated.user_id, notification_id)
    await uow.commit()
    return result


@router.post("/reminders/process", response_model=ProcessRemindersResponse)
async def post_process_reminders(
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
    as_of: date | None = None,
) -> ProcessRemindersResponse:
    created, email = await process_reminders(
        uow.session, authenticated.user_id, as_of or ecuador_today()
    )
    # Inbox row and email job are committed together. A worker handles delivery
    # after this request returns; a failure can never undo the inbox item.
    await uow.commit()
    return ProcessRemindersResponse(
        created_count=len(created),
        email_sent_count=0,
        email_failed_count=0,
        email_queued_count=len(created) if email else 0,
    )
