"""Company cash-flow API; separate from monthly financial statements."""

import csv
import io
from datetime import date, datetime
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Response

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import UnprocessableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.cash_flow.schemas import (
    CashExecutionRecordResponse,
    CashFlowResponse,
    CashMovementCancel,
    CashMovementCreate,
    CashMovementRecordResponse,
    CashMovementUpdate,
    CashOpeningBalanceResponse,
    CashOpeningBalanceWrite,
    CashSettlementReversal,
    CashSettlementWrite,
)
from app.modules.cash_flow.service import (
    add_settlement,
    cancel_movement,
    create_movement,
    get_cash_flow,
    reverse_settlement,
    set_opening_balance,
    update_movement,
)
from app.modules.identity.sessions import AuthenticatedSession

router = APIRouter(prefix="/companies", tags=["cash-flow"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]
ECUADOR = ZoneInfo("America/Guayaquil")


def _filters(fecha_desde: date | None, fecha_hasta: date | None) -> None:
    if fecha_desde is not None and fecha_hasta is not None and fecha_desde > fecha_hasta:
        raise UnprocessableError(
            "CASH_FLOW_DATE_RANGE_INVALID", "La fecha inicial no puede ser posterior a la final."
        )


_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def spreadsheet_safe(value: str) -> str:
    """Evita que una hoja de cálculo interprete texto libre como fórmula."""
    return f"'{value}" if value.startswith(_FORMULA_PREFIXES) else value


@router.get(
    "/{company_id}/cash-flow",
    response_model=CashFlowResponse,
    summary="Consultar saldo y proyección de caja de una empresa propia",
)
async def get_company_cash_flow(
    company_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    fecha_corte: date | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    tipo: str | None = Query(default=None, pattern="^(COBRO|PAGO)$"),
    estado: str | None = Query(
        default=None, pattern="^(PROGRAMADO|PARCIAL|EJECUTADO|VENCIDO|CANCELADO)$"
    ),
) -> CashFlowResponse:
    _filters(fecha_desde, fecha_hasta)
    return await get_cash_flow(
        uow.session,
        authenticated.user_id,
        company_id,
        as_of=fecha_corte or datetime.now(ECUADOR).date(),
        date_from=fecha_desde,
        date_to=fecha_hasta,
        direction=tipo,  # type: ignore[arg-type]
        state=estado,  # type: ignore[arg-type]
    )


@router.put(
    "/{company_id}/cash-flow/opening-balance",
    response_model=CashOpeningBalanceResponse,
    summary="Crear o corregir el saldo inicial de caja",
)
async def put_cash_opening_balance(
    company_id: UUID,
    payload: CashOpeningBalanceWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CashOpeningBalanceResponse:
    result = await set_opening_balance(uow.session, authenticated.user_id, company_id, payload)
    await uow.commit()
    return CashOpeningBalanceResponse.model_validate(result)


@router.post(
    "/{company_id}/cash-flow/movements",
    response_model=CashMovementRecordResponse,
    status_code=201,
    summary="Programar un cobro o pago",
)
async def post_cash_movement(
    company_id: UUID,
    payload: CashMovementCreate,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CashMovementRecordResponse:
    result = await create_movement(uow.session, authenticated.user_id, company_id, payload)
    await uow.commit()
    return CashMovementRecordResponse.model_validate(result)


@router.patch(
    "/{company_id}/cash-flow/movements/{movement_id}",
    response_model=CashMovementRecordResponse,
    summary="Corregir un movimiento programado y guardar su historial",
)
async def patch_cash_movement(
    company_id: UUID,
    movement_id: UUID,
    payload: CashMovementUpdate,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CashMovementRecordResponse:
    result = await update_movement(
        uow.session, authenticated.user_id, company_id, movement_id, payload
    )
    await uow.commit()
    return CashMovementRecordResponse.model_validate(result)


@router.patch(
    "/{company_id}/cash-flow/movements/{movement_id}/cancel",
    response_model=CashMovementRecordResponse,
    summary="Cancelar un movimiento sin borrar su historial",
)
async def patch_cancel_cash_movement(
    company_id: UUID,
    movement_id: UUID,
    payload: CashMovementCancel,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CashMovementRecordResponse:
    result = await cancel_movement(
        uow.session, authenticated.user_id, company_id, movement_id, payload.revision
    )
    await uow.commit()
    return CashMovementRecordResponse.model_validate(result)


@router.post(
    "/{company_id}/cash-flow/movements/{movement_id}/settlements",
    response_model=CashExecutionRecordResponse,
    status_code=201,
    summary="Registrar un cobro o pago total o parcial",
)
async def post_cash_settlement(
    company_id: UUID,
    movement_id: UUID,
    payload: CashSettlementWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CashExecutionRecordResponse:
    result = await add_settlement(
        uow.session, authenticated.user_id, company_id, movement_id, payload
    )
    await uow.commit()
    return CashExecutionRecordResponse.model_validate(result)


@router.post(
    "/{company_id}/cash-flow/movements/{movement_id}/settlements/{execution_id}/reverse",
    response_model=CashExecutionRecordResponse,
    status_code=201,
    summary="Revertir una ejecución con un evento compensatorio",
)
async def post_cash_settlement_reversal(
    company_id: UUID,
    movement_id: UUID,
    execution_id: UUID,
    payload: CashSettlementReversal,
    uow: Uow,
    authenticated: CurrentSession,
    _csrf: CsrfProtected,
) -> CashExecutionRecordResponse:
    result = await reverse_settlement(
        uow.session,
        authenticated.user_id,
        company_id,
        movement_id,
        execution_id,
        payload,
    )
    await uow.commit()
    return CashExecutionRecordResponse.model_validate(result)


@router.get(
    "/{company_id}/cash-flow/export.csv",
    response_class=Response,
    summary="Exportar movimientos y proyección de caja en CSV",
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
async def export_company_cash_flow(
    company_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    fecha_corte: date | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    tipo: str | None = Query(default=None, pattern="^(COBRO|PAGO)$"),
    estado: str | None = Query(
        default=None, pattern="^(PROGRAMADO|PARCIAL|EJECUTADO|VENCIDO|CANCELADO)$"
    ),
) -> Response:
    _filters(fecha_desde, fecha_hasta)
    cutoff = fecha_corte or datetime.now(ECUADOR).date()
    cash_flow = await get_cash_flow(
        uow.session,
        authenticated.user_id,
        company_id,
        as_of=cutoff,
        date_from=fecha_desde,
        date_to=fecha_hasta,
        direction=tipo,  # type: ignore[arg-type]
        state=estado,  # type: ignore[arg-type]
        include_history=False,
    )
    content = io.StringIO(newline="")
    writer = csv.writer(content)
    writer.writerow(["Fecha de corte", cutoff.isoformat()])
    writer.writerow(["Desde", fecha_desde.isoformat() if fecha_desde else "Todas"])
    writer.writerow(["Hasta", fecha_hasta.isoformat() if fecha_hasta else "Todas"])
    writer.writerow(["Tipo", tipo or "Todos"])
    writer.writerow(["Estado", estado or "Todos"])
    writer.writerow([])
    writer.writerow(
        [
            "Fecha prevista",
            "Fecha efectiva",
            "Dirección",
            "Concepto",
            "Monto USD",
            "Ejecutado USD",
            "Pendiente USD",
            "Estado",
            "Origen",
            "Código de obligación",
            "Certeza",
        ]
    )
    for item in cash_flow.movimientos:
        obligation = item.obligacion
        writer.writerow(
            [
                item.fecha_prevista.isoformat(),
                item.fecha_efectiva.isoformat() if item.fecha_efectiva else "",
                item.tipo,
                spreadsheet_safe(item.concepto),
                f"{item.monto:.2f}",
                f"{item.monto_ejecutado:.2f}",
                f"{item.monto_pendiente:.2f}",
                item.estado,
                item.origen,
                obligation.codigo if obligation else "",
                obligation.estado_monto if obligation else "",
            ]
        )
    filename = f"safe-caja-{cutoff.isoformat()}.csv"
    return Response(
        content="\ufeff" + content.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
