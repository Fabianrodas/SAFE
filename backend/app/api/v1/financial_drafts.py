"""Company-owned financial draft API."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, StrictStr

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.finance.drafts import (
    get_financial_draft,
    list_financial_drafts,
    save_financial_draft,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(tags=["financial-drafts"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class FinancialDraftRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    periodo: date
    valores: dict[StrictStr, StrictStr] = Field(max_length=100)
    observaciones: StrictStr | None = Field(default=None, max_length=2000)


@router.put(
    "/companies/{company_id}/financial-drafts",
    summary="Crear o actualizar el borrador financiero de un periodo",
)
async def put_financial_draft(
    company_id: UUID,
    payload: FinancialDraftRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await save_financial_draft(
        uow.session,
        authenticated.user_id,
        company_id,
        payload.periodo,
        payload.valores,
        payload.observaciones,
    )
    await uow.commit()
    return result


@router.get("/me/financial-drafts", summary="Listar borradores de la empresa activa")
async def get_my_financial_drafts(
    uow: Uow, authenticated: CurrentSession
) -> list[dict[str, object]]:
    return await list_financial_drafts(uow.session, authenticated.user_id, authenticated.session_id)


@router.get(
    "/companies/{company_id}/financial-drafts/{draft_id}",
    summary="Consultar un borrador propio",
)
async def get_company_financial_draft(
    company_id: UUID,
    draft_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> dict[str, object]:
    return await get_financial_draft(uow.session, authenticated.user_id, company_id, draft_id)
