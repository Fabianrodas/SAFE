"""Code-owned email copy for collaborator notification emails."""

from dataclasses import dataclass
from typing import Literal

CollaboratorNotificationType = Literal["NEW_REQUEST", "NEW_REVIEW"]


@dataclass(frozen=True)
class RenderedNotificationEmail:
    subject: str
    body: str


_SUBJECTS: dict[CollaboratorNotificationType, str] = {
    "NEW_REQUEST": "Tienes una nueva solicitud en SAFE",
    "NEW_REVIEW": "Recibiste una reseña en SAFE",
}


def render_collaborator_notification(
    notification_type: str, *, title: str, message: str
) -> RenderedNotificationEmail:
    """Apply a fixed subject and plain-text body to a supported notification."""
    if notification_type == "NEW_REQUEST":
        subject = _SUBJECTS["NEW_REQUEST"]
    elif notification_type == "NEW_REVIEW":
        subject = _SUBJECTS["NEW_REVIEW"]
    else:
        raise ValueError("unsupported collaborator notification email type")
    return RenderedNotificationEmail(
        subject=subject,
        body=f"{title}\n\n{message}",
    )
