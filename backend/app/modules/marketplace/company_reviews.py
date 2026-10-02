"""Company-authored reviews after an owned service has been completed."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.modules.collaborators.notification_schemas import CollaboratorNotificationCategory
from app.modules.collaborators.notifications import create_collaborator_notification
from app.modules.marketplace.company_requests import _company_scope
from app.modules.marketplace.schemas import MarketplaceCompanyReview, MarketplaceCompanyReviewCreate
from app.modules.notifications.email_delivery import EmailNotification


async def create_company_marketplace_review(
    session: AsyncSession,
    *,
    user_id: UUID,
    session_id: UUID,
    request_id: UUID,
    payload: MarketplaceCompanyReviewCreate,
    notification_emails: list[EmailNotification] | None = None,
) -> MarketplaceCompanyReview:
    company_id = await _company_scope(session, user_id=user_id, session_id=session_id)
    request = (
        (
            await session.execute(
                text(
                    "SELECT request.estado AS request_state,request.colaborador_id, "
                    "appointment.estado AS appointment_state "
                    "FROM public.solicitud_contacto request "
                    "LEFT JOIN public.cita appointment "
                    "ON appointment.solicitud_contacto_id=request.solicitud_contacto_id "
                    "WHERE request.empresa_id=:company_id "
                    "AND request.solicitud_contacto_id=:request_id FOR UPDATE OF request"
                ),
                {"company_id": company_id, "request_id": request_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if request is None:
        raise NotFoundError("MARKETPLACE_REQUEST_NOT_FOUND", "No encontramos esta solicitud.")
    if request["request_state"] != "FINALIZADA" or request["appointment_state"] != "COMPLETADA":
        raise ConflictError(
            "MARKETPLACE_REVIEW_REQUIRES_FINALIZED_REQUEST",
            "La reseña estará disponible cuando el servicio figure como finalizado y completado.",
        )

    created = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.resena_colaborador "
                    "(solicitud_contacto_id,calificacion,comentario,estado) "
                    "VALUES (:request_id,:rating,:comment,'PUBLICADA') "
                    "ON CONFLICT (solicitud_contacto_id) DO NOTHING "
                    "RETURNING resena_id,calificacion,comentario,estado,created_at"
                ),
                {
                    "request_id": request_id,
                    "rating": payload.calificacion,
                    "comment": payload.comentario,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if created is None:
        raise ConflictError(
            "MARKETPLACE_REVIEW_ALREADY_EXISTS", "Esta solicitud ya tiene una reseña."
        )
    email_notification = await create_collaborator_notification(
        session,
        collaborator_id=request["colaborador_id"],
        category=CollaboratorNotificationCategory.NEW_REVIEW,
        title="Recibiste una reseña",
        message="Una empresa dejó una nueva reseña en tu perfil profesional.",
        priority="NORMAL",
        destination="/app/perfil/resenas",
    )
    if email_notification is not None and notification_emails is not None:
        notification_emails.append(email_notification)
    return MarketplaceCompanyReview(
        id=created["resena_id"],
        calificacion=created["calificacion"],
        comentario=created["comentario"],
        estado=created["estado"],
        created_at=created["created_at"],
    )
