"""Public contact intake without an email delivery dependency."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Response, status

from app.core.csrf import require_csrf_token
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.public_contact.requests import (
    PublicContactInput,
    PublicContactReceipt,
    persist_public_contact_request,
)

router = APIRouter(tags=["public_contact"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.post(
    "/public/contact-requests",
    response_model=PublicContactReceipt,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una consulta del formulario público de contacto",
)
async def create_public_contact_request(
    payload: PublicContactInput,
    response: Response,
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
    uow: Uow,
    _: CsrfProtected,
) -> PublicContactReceipt:
    result = await persist_public_contact_request(uow.session, payload, idempotency_key)
    await uow.commit()
    if not result.created:
        response.status_code = status.HTTP_200_OK
    return result.receipt
