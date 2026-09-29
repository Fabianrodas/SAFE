"""Authenticated inbox and idempotent tax reminder processing."""

import logging
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.email import EmailAdapter
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.notifications.schemas import (
    MarkNotificationReadResponse,
    NotificationListResponse,
    ProcessRemindersResponse,
)
from app.modules.notifications.service import (
    list_notifications,
    mark_notification_read,
    process_reminders,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/notifications", tags=["notifications"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get("", response_model=NotificationListResponse)
async def get_notifications(
    uow: Uow,
    authenticated: CurrentSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> NotificationListResponse:
    return NotificationListResponse(
        items=await list_notifications(uow.session, authenticated.user_id, limit)
    )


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
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
    as_of: date | None = None,
) -> ProcessRemindersResponse:
    created, email = await process_reminders(
        uow.session, authenticated.user_id, as_of or date.today()
    )
    # Commit internal notifications before best-effort email delivery. An email failure
    # must never roll back the durable inbox entry.
    await uow.commit()
    adapter: EmailAdapter | None = getattr(request.app.state, "email_adapter", None)
    sent = failed = 0
    send_notification = getattr(adapter, "send_notification", None)
    if email and send_notification is not None:
        for notification in created:
            try:
                await send_notification(
                    email=email,
                    title=notification["titulo"],
                    message=notification["mensaje"],
                )
                sent += 1
            except Exception:
                failed += 1
                logger.warning("Fallo envío opcional de notificación; el inbox ya quedó guardado.")
    return ProcessRemindersResponse(
        created_count=len(created), email_sent_count=sent, email_failed_count=failed
    )
