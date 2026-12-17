"""Company-owned financial draft API."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, StrictStr, model_validator

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import ConflictError, UnprocessableError
from app.core.periods import Vista
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.finance.comparisons import compare_indicator_records
from app.modules.finance.drafts import (
    confirm_financial_record,
    get_company_financial_usage,
    get_financial_draft,
    get_financial_record,
    get_financial_record_history,
    list_company_financial_indicator_history,
    list_financial_drafts,
    list_financial_records,
    save_financial_draft,
)
from app.modules.finance.indicators import get_persisted_indicators
from app.modules.finance.main_indicators import (
    FinancialIndicatorCatalogResponse,
    MainIndicatorsRequest,
    MainIndicatorsResponse,
    get_company_financial_indicator_catalog,
    get_main_indicators,
    save_main_indicators,
)
from app.modules.finance.periods import get_financial_period_view
from app.modules.finance.response_schemas import (
    ConfirmedFinancialRecordResponse,
    FinancialDraftResponse,
    FinancialIndicatorComparisonResponse,
    FinancialIndicatorHistoryResponse,
    FinancialIndicatorResponse,
    FinancialPeriodViewResponse,
    FinancialRecordVersionResponse,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(tags=["financial-drafts"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class FinancialUsageResponse(BaseModel):
    registros: int
    vigentes: int


@router.get(
    "/companies/{company_id}/financial-usage",
    response_model=FinancialUsageResponse,
    summary="Consultar el conteo completo de registros financieros de una empresa propia",
)
async def get_financial_usage_endpoint(
    company_id: UUID, uow: Uow, authenticated: CurrentSession
) -> dict[str, int]:
    return await get_company_financial_usage(uow.session, authenticated.user_id, company_id)


@router.get(
    "/companies/{company_id}/financial-record-comparison",
    response_model=FinancialIndicatorComparisonResponse,
    summary="Comparar indicadores históricos y referencias sectoriales",
)
async def get_company_financial_record_comparison(
    company_id: UUID,
    record_a_id: UUID,
    record_b_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> dict[str, object]:
    if record_a_id == record_b_id:
        raise UnprocessableError(
            "FINANCIAL_COMPARISON_RECORDS_MUST_DIFFER",
            "Selecciona dos periodos financieros distintos.",
        )
    record_a = await get_financial_record(
        uow.session, authenticated.user_id, company_id, record_a_id
    )
    record_b = await get_financial_record(
        uow.session, authenticated.user_id, company_id, record_b_id
    )
    if record_a["periodo"] == record_b["periodo"]:
        raise UnprocessableError(
            "FINANCIAL_COMPARISON_PERIODS_MUST_DIFFER",
            "Selecciona dos meses distintos para comparar.",
        )
    if record_a["estado"] == "BORRADOR" or record_b["estado"] == "BORRADOR":
        raise ConflictError(
            "FINANCIAL_COMPARISON_REQUIRES_CONFIRMED_RECORDS",
            "Confirma ambos registros antes de comparar sus indicadores.",
        )
    if record_a["estado"] != "VIGENTE" or record_b["estado"] != "VIGENTE":
        raise ConflictError(
            "FINANCIAL_COMPARISON_REQUIRES_CURRENT_RECORDS",
            "Solo puedes comparar la versión vigente de cada mes.",
        )
    if not record_a["periodo_cerrado"] or not record_b["periodo_cerrado"]:
        raise ConflictError(
            "FINANCIAL_COMPARISON_REQUIRES_CLOSED_PERIODS",
            "Espera a que cierre el mes para comparar sus datos.",
        )
    if not record_a["cierre_completo"] or not record_b["cierre_completo"]:
        raise ConflictError(
            "FINANCIAL_COMPARISON_REQUIRES_COMPLETE_RECORDS",
            "Completa los datos faltantes antes de comparar estos cierres.",
        )
    return await compare_indicator_records(uow.session, record_a_id, record_b_id)


@router.get(
    "/companies/{company_id}/financial-period-view",
    response_model=FinancialPeriodViewResponse,
    summary="Comparar mes, año a la fecha o 12 meses móviles con el año anterior",
)
async def get_company_financial_period_view(
    company_id: UUID,
    vista: Vista,
    corte: date,
    uow: Uow,
    authenticated: CurrentSession,
    referencia: date | None = None,
) -> dict[str, object]:
    return await get_financial_period_view(
        uow.session, authenticated.user_id, company_id, vista, corte, referencia
    )


@router.get(
    "/companies/{company_id}/financial-indicator-history",
    response_model=list[FinancialIndicatorHistoryResponse],
    summary="Consultar indicadores guardados de periodos confirmados",
)
async def get_company_financial_indicator_history(
    company_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    limit: int = Query(default=12, ge=1, le=24),
) -> list[dict[str, object]]:
    return await list_company_financial_indicator_history(
        uow.session, authenticated.user_id, company_id, limit
    )


class FinancialDraftRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    periodo: date
    valores: dict[StrictStr, StrictStr] = Field(max_length=100)
    eliminar: list[StrictStr] = Field(default_factory=list, max_length=100)
    revision_borrador: int | None = Field(default=None, ge=1)
    observaciones: StrictStr | None = Field(default=None, max_length=2000)
    sin_actividad: bool = False

    @model_validator(mode="after")
    def no_editar_y_eliminar_el_mismo_concepto(self) -> "FinancialDraftRequest":
        if len(self.eliminar) != len(set(self.eliminar)):
            raise ValueError("No repitas códigos en eliminar.")
        overlap = set(self.valores) & set(self.eliminar)
        if overlap:
            raise ValueError("Un concepto no se puede guardar y eliminar en la misma solicitud.")
        return self


@router.put(
    "/companies/{company_id}/financial-drafts",
    response_model=FinancialDraftResponse,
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
        deleted_codes=payload.eliminar,
        expected_revision=payload.revision_borrador,
        sin_actividad=payload.sin_actividad,
    )
    await uow.commit()
    return result


@router.get(
    "/me/financial-drafts",
    response_model=list[FinancialDraftResponse],
    summary="Listar borradores de la empresa activa",
)
async def get_my_financial_drafts(
    uow: Uow, authenticated: CurrentSession
) -> list[dict[str, object]]:
    return await list_financial_drafts(
        uow.session,
        authenticated.user_id,
        authenticated.session_id,
        authenticated.active_company_id,
    )


@router.get(
    "/me/financial-records",
    response_model=list[FinancialDraftResponse],
    summary="Listar versiones financieras de la empresa activa",
)
async def get_my_financial_records(
    uow: Uow, authenticated: CurrentSession
) -> list[dict[str, object]]:
    return await list_financial_records(
        uow.session,
        authenticated.user_id,
        authenticated.session_id,
        authenticated.active_company_id,
    )


@router.get(
    "/companies/{company_id}/financial-drafts/{draft_id}",
    response_model=FinancialDraftResponse,
    summary="Consultar un borrador propio",
)
async def get_company_financial_draft(
    company_id: UUID,
    draft_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> dict[str, object]:
    return await get_financial_draft(uow.session, authenticated.user_id, company_id, draft_id)


@router.get(
    "/companies/{company_id}/financial-records/{record_id}",
    response_model=FinancialDraftResponse,
    summary="Consultar un registro financiero propio",
)
async def get_company_financial_record(
    company_id: UUID,
    record_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> dict[str, object]:
    return await get_financial_record(uow.session, authenticated.user_id, company_id, record_id)


@router.get(
    "/companies/{company_id}/financial-records/{record_id}/history",
    response_model=list[FinancialRecordVersionResponse],
    summary="Consultar las versiones confirmadas de un mes financiero",
)
async def get_company_financial_record_history(
    company_id: UUID,
    record_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> list[dict[str, object]]:
    return await get_financial_record_history(
        uow.session, authenticated.user_id, company_id, record_id
    )


@router.get(
    "/companies/{company_id}/financial-records/{record_id}/indicators",
    response_model=list[FinancialIndicatorResponse],
    summary="Consultar indicadores financieros versionados",
)
async def get_company_financial_indicators(
    company_id: UUID,
    record_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> list[dict[str, object]]:
    record = await get_financial_record(uow.session, authenticated.user_id, company_id, record_id)
    if record["estado"] == "BORRADOR":
        raise ConflictError(
            "FINANCIAL_INDICATORS_NOT_AVAILABLE",
            "Confirma el registro financiero antes de consultar sus indicadores.",
        )
    if not record["cierre_completo"]:
        raise ConflictError(
            "FINANCIAL_INDICATORS_NOT_AVAILABLE",
            "Completa los datos faltantes antes de consultar los indicadores de este registro.",
        )
    return await get_persisted_indicators(uow.session, record_id)


@router.post(
    "/companies/{company_id}/financial-drafts/{draft_id}/confirm",
    response_model=ConfirmedFinancialRecordResponse,
    summary="Confirmar un borrador como versión vigente",
)
async def post_confirm_financial_record(
    company_id: UUID,
    draft_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await confirm_financial_record(
        uow.session, authenticated.user_id, company_id, draft_id
    )
    await uow.commit()
    return result


@router.get(
    "/companies/{company_id}/financial-indicator-catalog",
    response_model=FinancialIndicatorCatalogResponse,
    summary="Consultar los indicadores activos para el sector de la empresa",
)
async def read_company_financial_indicator_catalog(
    company_id: UUID, uow: Uow, authenticated: CurrentSession
) -> FinancialIndicatorCatalogResponse:
    return await get_company_financial_indicator_catalog(
        uow.session, authenticated.user_id, company_id
    )


@router.get(
    "/companies/{company_id}/main-indicators",
    response_model=MainIndicatorsResponse,
    summary="Consultar los cuatro indicadores principales de la empresa",
)
async def read_main_indicators(
    company_id: UUID, uow: Uow, authenticated: CurrentSession
) -> MainIndicatorsResponse:
    return await get_main_indicators(uow.session, authenticated.user_id, company_id)


@router.put(
    "/companies/{company_id}/main-indicators",
    response_model=MainIndicatorsResponse,
    summary="Guardar los cuatro indicadores principales de la empresa",
)
async def put_main_indicators(
    company_id: UUID,
    payload: MainIndicatorsRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> MainIndicatorsResponse:
    result = await save_main_indicators(uow.session, authenticated.user_id, company_id, payload)
    await uow.commit()
    return result
