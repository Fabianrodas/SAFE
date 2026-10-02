"""Best-effort email delivery after the owning transaction commits."""

import logging
from collections.abc import Iterable
from dataclasses import dataclass

from app.modules.identity.email import EmailAdapter

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class EmailNotification:
    email: str
    title: str
    message: str


async def deliver_email_notifications(
    adapter: EmailAdapter | None,
    notifications: Iterable[EmailNotification],
) -> tuple[int, int]:
    """Send optional mail without undoing an already committed inbox event."""
    if adapter is None:
        return 0, 0

    sent = failed = 0
    for notification in notifications:
        try:
            await adapter.send_notification(
                email=notification.email,
                title=notification.title,
                message=notification.message,
            )
            sent += 1
        except Exception:
            failed += 1
            logger.warning("Fallo envío opcional de notificación; el inbox ya quedó guardado.")
    return sent, failed
