"""Code-owned email copy for collaborator notification emails."""

from dataclasses import dataclass
from typing import Literal, cast

CollaboratorNotificationType = Literal[
    "NEW_REQUEST",
    "NEW_REVIEW",
    "CANCELLATION_RESCHEDULE",
    "APPOINTMENT_REMINDER",
    "PRODUCT_UPDATES",
]


@dataclass(frozen=True)
class RenderedNotificationEmail:
    subject: str
    body: str


_SUBJECTS: dict[CollaboratorNotificationType, str] = {
    "NEW_REQUEST": "Tienes una nueva solicitud en SAFE",
    "NEW_REVIEW": "Recibiste una reseña en SAFE",
    "CANCELLATION_RESCHEDULE": "Hay un cambio en una de tus solicitudes de SAFE",
    "APPOINTMENT_REMINDER": "Recordatorio de tu cita en SAFE",
    "PRODUCT_UPDATES": "Novedades de SAFE",
}
# Categorías que el worker puede enviar por correo; el resto solo vive en la bandeja.
EMAIL_NOTIFICATION_TYPES: tuple[str, ...] = tuple(_SUBJECTS)


def render_collaborator_notification(
    notification_type: str, *, title: str, message: str
) -> RenderedNotificationEmail:
    """Apply a fixed subject and plain-text body to a supported notification."""
    subject = _SUBJECTS.get(cast(CollaboratorNotificationType, notification_type))
    if subject is None:
        raise ValueError("unsupported collaborator notification email type")
    return RenderedNotificationEmail(
        subject=subject,
        body=f"{title}\n\n{message}",
    )
