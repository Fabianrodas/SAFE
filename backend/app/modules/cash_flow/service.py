"""Owner-scoped cash ledger writes and a transparent 30-day projection."""

from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.cash_flow.schemas import (
    CashDirection,
    CashFlowResponse,
    CashMovementCreate,
    CashMovementState,
    CashMovementUpdate,
    CashOpeningBalanceWrite,
    CashSettlementReversal,
    CashSettlementWrite,
)

_ECUADOR_TIMEZONE = ZoneInfo("America/Guayaquil")

_COMPANY = text(
    "SELECT company.empresa_id,role.codigo AS role FROM public.empresa company "
    "JOIN public.usuario account USING(usuario_id) "
    "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
    "WHERE company.empresa_id=:company_id AND company.usuario_id=:user_id "
    "AND company.estado='ACTIVA' AND account.estado='ACTIVO' AND account.deleted_at IS NULL"
)

_OPENING = text(
    "SELECT empresa_id,monto,moneda,fecha_corte,revision,updated_at "
    "FROM public.saldo_inicial_caja WHERE empresa_id=:company_id FOR UPDATE"
)

_MOVEMENT = text(
    "SELECT movement.movimiento_id,movement.empresa_id,movement.tipo,movement.concepto,"
    "movement.monto,movement.moneda,movement.fecha_prevista,movement.obligacion_empresa_id,"
    "movement.estado,movement.revision,movement.created_by,movement.updated_by,"
    "movement.created_at,movement.updated_at,"
    "COALESCE(sum(CASE WHEN execution.tipo_evento='EJECUCION' THEN execution.monto "
    "ELSE -execution.monto END),0)::numeric(18,2) AS monto_ejecutado "
    ",max(execution.fecha_efectiva) FILTER (WHERE execution.tipo_evento='EJECUCION') "
    "AS fecha_efectiva FROM public.movimiento_caja movement "
    "LEFT JOIN public.ejecucion_movimiento_caja execution USING(movimiento_id) "
    "WHERE movement.empresa_id=:company_id AND movement.movimiento_id=:movement_id "
    "GROUP BY movement.movimiento_id"
)


def _not_found() -> NotFoundError:
    return NotFoundError("CASH_FLOW_NOT_FOUND", "No encontramos la caja solicitada.")


def _as_money(value: object) -> Decimal:
    return Decimal(str(value or 0)).quantize(Decimal("0.01"))


def _audit_values(row: Any) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in dict(row).items():
        if isinstance(value, (UUID, date)):
            result[key] = value.isoformat() if isinstance(value, date) else str(value)
        elif isinstance(value, Decimal):
            result[key] = str(value)
        else:
            result[key] = value
    return result


async def _require_company(session: AsyncSession, user_id: UUID, company_id: UUID) -> None:
    row = (await session.execute(_COMPANY, {"user_id": user_id, "company_id": company_id})).first()
    if row is None or row.role != "EMPRESA":
        raise _not_found()


async def set_opening_balance(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    payload: CashOpeningBalanceWrite,
) -> dict[str, object]:
    await _require_company(session, user_id, company_id)
    if payload.fecha_corte > datetime.now(_ECUADOR_TIMEZONE).date():
        raise UnprocessableError(
            "CASH_OPENING_BALANCE_DATE_IN_FUTURE",
            "La fecha del saldo inicial no puede estar en el futuro.",
        )
    current = (await session.execute(_OPENING, {"company_id": company_id})).mappings().one_or_none()
    if current is None:
        if payload.revision is not None:
            raise ConflictError(
                "CASH_OPENING_BALANCE_REVISION_CONFLICT",
                "El saldo inicial cambió. Actualiza la página y vuelve a intentarlo.",
            )
        inserted = (
            (
                await session.execute(
                    text(
                        "INSERT INTO public.saldo_inicial_caja "
                        "(empresa_id,monto,fecha_corte,revision) "
                        "VALUES (:company_id,:amount,:cutoff,1) "
                        "ON CONFLICT DO NOTHING RETURNING *"
                    ),
                    {
                        "company_id": company_id,
                        "amount": payload.monto,
                        "cutoff": payload.fecha_corte,
                    },
                )
            )
            .mappings()
            .one_or_none()
        )
        if inserted is None:
            # Otra petición creó el saldo inicial al mismo tiempo: es un conflicto esperado.
            raise ConflictError(
                "CASH_OPENING_BALANCE_REVISION_CONFLICT",
                "El saldo inicial cambió. Actualiza la página y vuelve a intentarlo.",
            )
        result = dict(inserted)
        await record_change(
            session,
            table="saldo_inicial_caja",
            record_id=company_id,
            action="INSERT",
            after=_audit_values(result),
            actor_id=user_id,
        )
        return result

    if payload.revision != current["revision"]:
        raise ConflictError(
            "CASH_OPENING_BALANCE_REVISION_CONFLICT",
            "El saldo inicial cambió. Actualiza la página y vuelve a intentarlo.",
        )
    if (
        _as_money(current["monto"]) == payload.monto
        and current["fecha_corte"] == payload.fecha_corte
    ):
        return dict(current)
    updated = (
        (
            await session.execute(
                text(
                    "UPDATE public.saldo_inicial_caja SET monto=:amount,fecha_corte=:cutoff,"
                    "revision=revision+1,updated_at=clock_timestamp() "
                    "WHERE empresa_id=:company_id RETURNING *"
                ),
                {"company_id": company_id, "amount": payload.monto, "cutoff": payload.fecha_corte},
            )
        )
        .mappings()
        .one()
    )
    result = dict(updated)
    await record_change(
        session,
        table="saldo_inicial_caja",
        record_id=company_id,
        action="UPDATE",
        before=_audit_values(current),
        after=_audit_values(result),
        actor_id=user_id,
    )
    return result


async def _check_obligation_link(
    session: AsyncSession,
    company_id: UUID,
    obligation_id: UUID | None,
    *,
    current_movement_id: UUID | None = None,
) -> None:
    if obligation_id is None:
        return
    row = (
        await session.execute(
            text(
                "SELECT obligacion_empresa_id FROM public.obligacion_empresa "
                "WHERE empresa_id=:company_id AND obligacion_empresa_id=:obligation_id "
                "AND estado NOT IN ('CUMPLIDA','NO_APLICA') AND retirada_perfil_en IS NULL "
                "FOR UPDATE"
            ),
            {"company_id": company_id, "obligation_id": obligation_id},
        )
    ).scalar_one_or_none()
    if row is None:
        raise _not_found()
    already_linked = await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.movimiento_caja "
            "WHERE obligacion_empresa_id=:obligation_id AND estado<>'CANCELADO' "
            "AND (CAST(:current_movement_id AS uuid) IS NULL OR "
            "movimiento_id<>CAST(:current_movement_id AS uuid)))"
        ),
        {"obligation_id": obligation_id, "current_movement_id": current_movement_id},
    )
    if already_linked:
        raise ConflictError(
            "CASH_OBLIGATION_ALREADY_LINKED",
            "Esta obligación ya está incluida en otro movimiento de caja.",
        )


async def create_movement(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    payload: CashMovementCreate,
) -> dict[str, object]:
    await _require_company(session, user_id, company_id)
    await _check_obligation_link(session, company_id, payload.obligacion_empresa_id)
    movement_id = uuid4()
    row = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.movimiento_caja "
                    "(movimiento_id,empresa_id,tipo,concepto,monto,moneda,fecha_prevista,"
                    "obligacion_empresa_id,created_by,updated_by) "
                    "VALUES (:id,:company_id,:type,:concept,:amount,:currency,:planned,:obligation,"
                    ":user_id,:user_id) RETURNING *"
                ),
                {
                    "id": movement_id,
                    "company_id": company_id,
                    "type": payload.tipo,
                    "concept": payload.concepto.strip(),
                    "amount": payload.monto,
                    "currency": payload.moneda,
                    "planned": payload.fecha_prevista,
                    "obligation": payload.obligacion_empresa_id,
                    "user_id": user_id,
                },
            )
        )
        .mappings()
        .one()
    )
    result = dict(row)
    await record_change(
        session,
        table="movimiento_caja",
        record_id=movement_id,
        action="INSERT",
        after=_audit_values(result),
        actor_id=user_id,
    )
    return result


async def _get_movement(session: AsyncSession, company_id: UUID, movement_id: UUID) -> Any:
    locked_id = await session.scalar(
        text(
            "SELECT movimiento_id FROM public.movimiento_caja "
            "WHERE empresa_id=:company_id AND movimiento_id=:movement_id FOR UPDATE"
        ),
        {"company_id": company_id, "movement_id": movement_id},
    )
    if locked_id is None:
        raise _not_found()
    row = (
        (await session.execute(_MOVEMENT, {"company_id": company_id, "movement_id": movement_id}))
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise _not_found()
    return row


async def update_movement(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    movement_id: UUID,
    payload: CashMovementUpdate,
) -> dict[str, object]:
    await _require_company(session, user_id, company_id)
    current = await _get_movement(session, company_id, movement_id)
    if current["estado"] == "CANCELADO":
        raise ConflictError("CASH_MOVEMENT_CANCELLED", "No puedes editar un movimiento cancelado.")
    if payload.revision != current["revision"]:
        raise ConflictError(
            "CASH_MOVEMENT_REVISION_CONFLICT",
            "El movimiento cambió. Actualiza la página antes de corregirlo.",
        )
    if payload.tipo != current["tipo"] and await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.ejecucion_movimiento_caja "
            "WHERE movimiento_id=:movement_id)"
        ),
        {"movement_id": movement_id},
    ):
        raise ConflictError(
            "CASH_MOVEMENT_HAS_SETTLEMENTS",
            "No puedes cambiar el tipo de un movimiento con ejecuciones registradas.",
        )
    if payload.monto < _as_money(current["monto_ejecutado"]):
        raise UnprocessableError(
            "CASH_MOVEMENT_BELOW_SETTLED_AMOUNT",
            "El monto no puede ser menor que lo ya ejecutado.",
        )
    await _check_obligation_link(
        session,
        company_id,
        payload.obligacion_empresa_id,
        current_movement_id=movement_id,
    )
    updated = (
        (
            await session.execute(
                text(
                    "UPDATE public.movimiento_caja SET tipo=:type,concepto=:concept,monto=:amount,"
                    "moneda=:currency,fecha_prevista=:planned,obligacion_empresa_id=:obligation,"
                    "revision=revision+1,updated_by=:user_id,updated_at=clock_timestamp() "
                    "WHERE movimiento_id=:movement_id AND empresa_id=:company_id RETURNING *"
                ),
                {
                    "type": payload.tipo,
                    "concept": payload.concepto.strip(),
                    "amount": payload.monto,
                    "currency": payload.moneda,
                    "planned": payload.fecha_prevista,
                    "obligation": payload.obligacion_empresa_id,
                    "user_id": user_id,
                    "movement_id": movement_id,
                    "company_id": company_id,
                },
            )
        )
        .mappings()
        .one()
    )
    result = dict(updated)
    await record_change(
        session,
        table="movimiento_caja",
        record_id=movement_id,
        action="UPDATE",
        before=_audit_values(current),
        after=_audit_values(result),
        actor_id=user_id,
    )
    return result


async def cancel_movement(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    movement_id: UUID,
    expected_revision: int,
) -> dict[str, object]:
    await _require_company(session, user_id, company_id)
    current = await _get_movement(session, company_id, movement_id)
    if current["estado"] == "CANCELADO":
        return dict(current)
    if expected_revision != current["revision"]:
        raise ConflictError(
            "CASH_MOVEMENT_REVISION_CONFLICT",
            "El movimiento cambió. Actualiza la página antes de cancelarlo.",
        )
    if _as_money(current["monto_ejecutado"]) != 0:
        raise ConflictError(
            "CASH_MOVEMENT_HAS_SETTLEMENTS",
            "Revierte las ejecuciones registradas antes de cancelar este movimiento.",
        )
    updated = (
        (
            await session.execute(
                text(
                    "UPDATE public.movimiento_caja SET estado='CANCELADO',revision=revision+1,"
                    "updated_by=:user_id,updated_at=clock_timestamp() "
                    "WHERE movimiento_id=:movement_id AND empresa_id=:company_id RETURNING *"
                ),
                {"user_id": user_id, "movement_id": movement_id, "company_id": company_id},
            )
        )
        .mappings()
        .one()
    )
    result = dict(updated)
    await record_change(
        session,
        table="movimiento_caja",
        record_id=movement_id,
        action="UPDATE",
        before=_audit_values(current),
        after=_audit_values(result),
        actor_id=user_id,
    )
    return result


async def add_settlement(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    movement_id: UUID,
    payload: CashSettlementWrite,
) -> dict[str, object]:
    await _require_company(session, user_id, company_id)
    movement = await _get_movement(session, company_id, movement_id)
    if movement["estado"] == "CANCELADO":
        raise ConflictError(
            "CASH_MOVEMENT_CANCELLED", "No puedes ejecutar un movimiento cancelado."
        )
    settled = _as_money(movement["monto_ejecutado"])
    if payload.monto > _as_money(movement["monto"]) - settled:
        raise UnprocessableError(
            "CASH_SETTLEMENT_EXCEEDS_REMAINDER",
            "El pago o cobro supera el saldo pendiente del movimiento.",
        )
    if payload.fecha_efectiva > datetime.now(_ECUADOR_TIMEZONE).date():
        raise UnprocessableError(
            "CASH_SETTLEMENT_DATE_IN_FUTURE",
            "La fecha efectiva no puede estar en el futuro.",
        )
    event_id = uuid4()
    row = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.ejecucion_movimiento_caja "
                    "(ejecucion_id,movimiento_id,tipo_evento,monto,fecha_efectiva,created_by) "
                    "VALUES (:id,:movement_id,'EJECUCION',:amount,:effective_date,:user_id) "
                    "RETURNING *"
                ),
                {
                    "id": event_id,
                    "movement_id": movement_id,
                    "amount": payload.monto,
                    "effective_date": payload.fecha_efectiva,
                    "user_id": user_id,
                },
            )
        )
        .mappings()
        .one()
    )
    result = dict(row)
    await record_change(
        session,
        table="ejecucion_movimiento_caja",
        record_id=event_id,
        action="INSERT",
        after=_audit_values(result),
        actor_id=user_id,
    )
    return result


async def reverse_settlement(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    movement_id: UUID,
    execution_id: UUID,
    payload: CashSettlementReversal,
) -> dict[str, object]:
    await _require_company(session, user_id, company_id)
    await _get_movement(session, company_id, movement_id)
    original = (
        (
            await session.execute(
                text(
                    "SELECT event.ejecucion_id,event.movimiento_id,event.tipo_evento,event.monto,"
                    "event.fecha_efectiva "
                    "FROM public.ejecucion_movimiento_caja event "
                    "WHERE event.ejecucion_id=:execution_id AND event.movimiento_id=:movement_id "
                    "FOR UPDATE"
                ),
                {"execution_id": execution_id, "movement_id": movement_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if original is None or original["tipo_evento"] != "EJECUCION":
        raise _not_found()
    already_reversed = await session.scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.ejecucion_movimiento_caja "
            "WHERE revierte_ejecucion_id=:execution_id)"
        ),
        {"execution_id": execution_id},
    )
    if already_reversed:
        raise ConflictError(
            "CASH_SETTLEMENT_ALREADY_REVERSED", "Esta ejecución ya tiene una reversión registrada."
        )
    if payload.fecha_efectiva > datetime.now(_ECUADOR_TIMEZONE).date():
        raise UnprocessableError(
            "CASH_SETTLEMENT_DATE_IN_FUTURE", "La fecha de reversión no puede estar en el futuro."
        )
    if payload.fecha_efectiva < original["fecha_efectiva"]:
        raise UnprocessableError(
            "CASH_REVERSAL_BEFORE_SETTLEMENT",
            "La reversión no puede tener una fecha anterior a la del movimiento que revierte.",
        )
    event_id = uuid4()
    row = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.ejecucion_movimiento_caja "
                    "(ejecucion_id,movimiento_id,tipo_evento,monto,fecha_efectiva,"
                    "revierte_ejecucion_id,created_by) "
                    "VALUES (:id,:movement_id,'REVERSO',:amount,:effective_date,"
                    ":original_id,:user_id) "
                    "RETURNING *"
                ),
                {
                    "id": event_id,
                    "movement_id": movement_id,
                    "amount": original["monto"],
                    "effective_date": payload.fecha_efectiva,
                    "original_id": execution_id,
                    "user_id": user_id,
                },
            )
        )
        .mappings()
        .one()
    )
    result = dict(row)
    await record_change(
        session,
        table="ejecucion_movimiento_caja",
        record_id=event_id,
        action="INSERT",
        after=_audit_values(result),
        actor_id=user_id,
    )
    return result


def _movement_state(movement: Any, settled: Decimal, as_of: date) -> CashMovementState:
    if movement["estado"] == "CANCELADO":
        return "CANCELADO"
    if settled >= _as_money(movement["monto"]):
        return "EJECUTADO"
    if movement["fecha_prevista"] < as_of:
        return "VENCIDO"
    if settled > 0:
        return "PARCIAL"
    return "PROGRAMADO"


async def get_cash_flow(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    *,
    as_of: date,
    date_from: date | None = None,
    date_to: date | None = None,
    direction: CashDirection | None = None,
    state: CashMovementState | None = None,
    include_history: bool = True,
) -> CashFlowResponse:
    await _require_company(session, user_id, company_id)
    horizon = as_of + timedelta(days=30)
    opening_row = (
        (
            await session.execute(
                text(
                    "SELECT monto,moneda,fecha_corte,revision FROM public.saldo_inicial_caja "
                    "WHERE empresa_id=:company_id"
                ),
                {"company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    opening = dict(opening_row) if opening_row is not None else None
    opening_amount = (
        _as_money(opening["monto"])
        if opening is not None and opening["fecha_corte"] <= as_of
        else Decimal("0.00")
    )
    opening_cutoff = (
        opening["fecha_corte"] if opening is not None and opening["fecha_corte"] <= as_of else None
    )
    movement_rows = (
        (
            await session.execute(
                text(
                    "SELECT movement.movimiento_id,movement.tipo,movement.concepto,movement.monto,"
                    "movement.moneda,movement.fecha_prevista,movement.obligacion_empresa_id,"
                    "movement.estado,movement.revision,"
                    "COALESCE(sum(CASE WHEN execution.fecha_efectiva<=:as_of "
                    "THEN CASE WHEN execution.tipo_evento='EJECUCION' THEN execution.monto "
                    "ELSE -execution.monto END ELSE 0 END),0)::numeric(18,2) AS executed_as_of,"
                    "COALESCE(sum(CASE WHEN execution.fecha_efectiva<=:as_of "
                    "AND (CAST(:opening_cutoff AS date) IS NULL OR "
                    "execution.fecha_efectiva>CAST(:opening_cutoff AS date)) "
                    "THEN CASE WHEN execution.tipo_evento='EJECUCION' THEN execution.monto "
                    "ELSE -execution.monto END ELSE 0 END),0)::numeric(18,2) "
                    "AS executed_after_opening,"
                    "max(execution.fecha_efectiva) FILTER (WHERE execution.tipo_evento='EJECUCION' "
                    "AND execution.fecha_efectiva<=:as_of) AS fecha_efectiva,"
                    "obligation.obligacion_id,obligation.codigo AS obligation_code,"
                    "obligation.nombre AS obligation_name,instance.estado_monto,"
                    "instance.traza_monto "
                    "FROM public.movimiento_caja movement "
                    "LEFT JOIN public.ejecucion_movimiento_caja execution USING(movimiento_id) "
                    "LEFT JOIN public.obligacion_empresa instance "
                    "ON instance.obligacion_empresa_id=movement.obligacion_empresa_id "
                    "LEFT JOIN public.obligacion obligation USING(obligacion_id) "
                    "WHERE movement.empresa_id=:company_id "
                    "GROUP BY movement.movimiento_id,obligation.obligacion_id,"
                    "instance.estado_monto,"
                    "instance.traza_monto ORDER BY movement.fecha_prevista,movement.created_at"
                ),
                {"company_id": company_id, "as_of": as_of, "opening_cutoff": opening_cutoff},
            )
        )
        .mappings()
        .all()
    )
    items: list[dict[str, Any]] = []
    forecast_changes: dict[date, Decimal] = defaultdict(Decimal)
    actual_balance = opening_amount
    for row in movement_rows:
        amount = _as_money(row["monto"])
        settled_through_cutoff = _as_money(row["executed_as_of"])
        settled_after_opening = _as_money(row["executed_after_opening"])
        signed = settled_after_opening if row["tipo"] == "COBRO" else -settled_after_opening
        actual_balance += signed
        pending = max(Decimal("0.00"), amount - settled_through_cutoff)
        item_state = _movement_state(row, settled_through_cutoff, as_of)
        if (
            row["estado"] != "CANCELADO"
            and pending > 0
            and as_of <= row["fecha_prevista"] <= horizon
        ):
            forecast_changes[row["fecha_prevista"]] += (
                pending if row["tipo"] == "COBRO" else -pending
            )
        obligation = None
        if row["obligacion_empresa_id"] is not None:
            obligation = {
                "obligacion_empresa_id": row["obligacion_empresa_id"],
                "codigo": row["obligation_code"],
                "nombre": row["obligation_name"],
                "estado_monto": row["estado_monto"],
                "traza_monto": row["traza_monto"],
            }
        items.append(
            {
                "movimiento_id": row["movimiento_id"],
                "tipo": row["tipo"],
                "concepto": row["concepto"],
                "monto": amount,
                "moneda": row["moneda"],
                "fecha_prevista": row["fecha_prevista"],
                "fecha_efectiva": row["fecha_efectiva"],
                "monto_ejecutado": settled_through_cutoff,
                "monto_pendiente": pending,
                "estado": item_state,
                "origen": "OBLIGACION" if obligation else "MANUAL",
                "revision": row["revision"],
                "obligacion": obligation,
                "_fecha_corte": row["fecha_prevista"],
            }
        )

    obligation_rows = (
        (
            await session.execute(
                text(
                    "SELECT instance.obligacion_empresa_id,obligation.codigo,obligation.nombre,"
                    "instance.fecha_limite,instance.monto_estimado,instance.estado_monto,"
                    "instance.traza_monto,instance.estado "
                    "FROM public.obligacion_empresa instance "
                    "JOIN public.obligacion obligation USING(obligacion_id) "
                    "WHERE instance.empresa_id=:company_id "
                    "AND instance.fecha_limite BETWEEN :start AND :end "
                    "AND instance.estado NOT IN ('CUMPLIDA','NO_APLICA') "
                    "AND instance.retirada_perfil_en IS NULL "
                    "AND NOT EXISTS (SELECT 1 FROM public.movimiento_caja movement "
                    "WHERE movement.obligacion_empresa_id=instance.obligacion_empresa_id "
                    "AND movement.estado<>'CANCELADO') "
                    "ORDER BY instance.fecha_limite,obligation.codigo"
                ),
                {
                    "company_id": company_id,
                    "start": as_of - timedelta(days=30),
                    "end": horizon,
                },
            )
        )
        .mappings()
        .all()
    )
    unquantified: list[dict[str, Any]] = []
    for obligation_row in obligation_rows:
        amount_status = obligation_row["estado_monto"]
        if (
            amount_status in {"ESTIMADO", "CERO_COMPROBADO"}
            and obligation_row["monto_estimado"] is not None
        ):
            amount = _as_money(obligation_row["monto_estimado"])
            forecast_changes[obligation_row["fecha_limite"]] -= amount
            obligation_source = {
                "obligacion_empresa_id": obligation_row["obligacion_empresa_id"],
                "codigo": obligation_row["codigo"],
                "nombre": obligation_row["nombre"],
                "estado_monto": amount_status,
                "traza_monto": obligation_row["traza_monto"],
            }
            items.append(
                {
                    "movimiento_id": obligation_row["obligacion_empresa_id"],
                    "tipo": "PAGO",
                    "concepto": obligation_row["nombre"],
                    "monto": amount,
                    "moneda": "USD",
                    "fecha_prevista": obligation_row["fecha_limite"],
                    "fecha_efectiva": None,
                    "monto_ejecutado": Decimal("0.00"),
                    "monto_pendiente": amount,
                    "estado": "VENCIDO" if obligation_row["fecha_limite"] < as_of else "PROGRAMADO",
                    "origen": "OBLIGACION",
                    "revision": None,
                    "obligacion": obligation_source,
                    "historial": [],
                    "_fecha_corte": obligation_row["fecha_limite"],
                }
            )
        elif amount_status in {"SIN_DATOS_PARA_ESTIMAR", "PENDIENTE_REVISION"}:
            unquantified.append(
                {
                    "obligacion_empresa_id": obligation_row["obligacion_empresa_id"],
                    "codigo": obligation_row["codigo"],
                    "nombre": obligation_row["nombre"],
                    "fecha_limite": obligation_row["fecha_limite"],
                    "estado_monto": amount_status,
                    "traza_monto": obligation_row["traza_monto"],
                }
            )

    daily: list[dict[str, object]] = []
    running = actual_balance
    for day_offset in range(31):
        current_date = as_of + timedelta(days=day_offset)
        running += forecast_changes[current_date]
        daily.append({"fecha": current_date, "saldo_cierre": running})

    visible = [
        item
        for item in items
        if item["origen"] == "OBLIGACION" or item["estado"] != "CANCELADO" or state == "CANCELADO"
    ]
    if date_from is not None:
        visible = [item for item in visible if item["_fecha_corte"] >= date_from]
    if date_to is not None:
        visible = [item for item in visible if item["_fecha_corte"] <= date_to]
    if direction is not None:
        visible = [item for item in visible if item["tipo"] == direction]
    if state is not None:
        visible = [item for item in visible if item["estado"] == state]
    visible.sort(key=lambda item: (item["_fecha_corte"], item["concepto"]))
    if include_history:
        movement_history: dict[UUID, list[dict[str, object]]] = defaultdict(list)
        movement_executions: dict[UUID, list[dict[str, object]]] = defaultdict(list)
        ids = [item["movimiento_id"] for item in visible if item["revision"] is not None]
        if ids:
            audit_rows = (
                (
                    await session.execute(
                        text(
                            "SELECT registro_id,accion,valores_anteriores,valores_nuevos,"
                            "created_at "
                            "FROM public.auditoria_cambio WHERE tabla_afectada='movimiento_caja' "
                            "AND registro_id=ANY(:ids) ORDER BY created_at,auditoria_cambio_id"
                        ),
                        {"ids": ids},
                    )
                )
                .mappings()
                .all()
            )
            for event in audit_rows:
                movement_history[event["registro_id"]].append(
                    {
                        "accion": event["accion"],
                        "valores_anteriores": event["valores_anteriores"],
                        "valores_nuevos": event["valores_nuevos"],
                        "fecha": event["created_at"],
                    }
                )
            execution_rows = (
                (
                    await session.execute(
                        text(
                            "SELECT ejecucion_id,movimiento_id,tipo_evento,monto,fecha_efectiva,"
                            "revierte_ejecucion_id FROM public.ejecucion_movimiento_caja "
                            "WHERE movimiento_id=ANY(:ids) "
                            "ORDER BY fecha_efectiva,created_at,ejecucion_id"
                        ),
                        {"ids": ids},
                    )
                )
                .mappings()
                .all()
            )
            for event in execution_rows:
                movement_executions[event["movimiento_id"]].append(
                    {
                        "ejecucion_id": event["ejecucion_id"],
                        "tipo_evento": event["tipo_evento"],
                        "monto": _as_money(event["monto"]),
                        "fecha_efectiva": event["fecha_efectiva"],
                        "revierte_ejecucion_id": event["revierte_ejecucion_id"],
                    }
                )

        for item in visible:
            item["historial"] = movement_history.get(item["movimiento_id"], [])
            item["ejecuciones"] = movement_executions.get(item["movimiento_id"], [])
    for item in visible:
        item.pop("_fecha_corte", None)
    if opening is not None:
        opening = {
            "monto": _as_money(opening["monto"]),
            "moneda": "USD",
            "fecha_corte": opening["fecha_corte"],
            "revision": opening["revision"],
            "historial": [
                {
                    "accion": event["accion"],
                    "valores_anteriores": event["valores_anteriores"],
                    "valores_nuevos": event["valores_nuevos"],
                    "fecha": event["created_at"],
                }
                for event in (
                    await session.execute(
                        text(
                            "SELECT accion,valores_anteriores,valores_nuevos,created_at "
                            "FROM public.auditoria_cambio "
                            "WHERE tabla_afectada='saldo_inicial_caja' "
                            "AND registro_id=:company_id ORDER BY created_at,auditoria_cambio_id"
                        ),
                        {"company_id": company_id},
                    )
                )
                .mappings()
                .all()
            ]
            if include_history
            else [],
        }
    return CashFlowResponse(
        empresa_id=company_id,
        fecha_corte=as_of,
        fecha_fin_proyeccion=horizon,
        saldo_inicial=opening,
        saldo_real=actual_balance,
        saldo_proyectado_30_dias=running,
        proyeccion=daily,
        movimientos=visible,
        obligaciones_sin_monto=unquantified,
    )
