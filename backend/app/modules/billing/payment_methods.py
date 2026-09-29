"""Account-owned payment methods backed by tokenized provider references."""

from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnprocessableError
from app.modules.billing.payment_gateway import PaymentGateway


async def _lock_account(session: AsyncSession, user_id: UUID) -> None:
    role = await session.scalar(
        text(
            "SELECT r.codigo FROM public.usuario u JOIN public.rol r USING(rol_id) "
            "WHERE u.usuario_id=:id AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
        ),
        {"id": user_id},
    )
    if role != "EMPRESA":
        raise ForbiddenError("COMPANY_ROLE_REQUIRED", "Los pagos requieren una cuenta Empresa.")
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"payment-methods:{user_id}"},
    )


async def list_payment_methods(session: AsyncSession, user_id: UUID) -> list[dict[str, object]]:
    await _lock_account(session, user_id)
    rows = (
        (
            await session.execute(
                text(
                    "SELECT metodo_pago_id, tipo, marca, ultimos_cuatro, mes_expiracion, "
                    "anio_expiracion, es_predeterminado, estado FROM public.metodo_pago "
                    "WHERE usuario_id=:id AND estado='ACTIVO' "
                    "ORDER BY es_predeterminado DESC, created_at, metodo_pago_id"
                ),
                {"id": user_id},
            )
        )
        .mappings()
        .all()
    )
    return [_view(row) for row in rows]


def _view(row: Any) -> dict[str, object]:
    return {
        "id": str(row["metodo_pago_id"]),
        "tipo": row["tipo"],
        "marca": row["marca"],
        "ultimos_cuatro": row["ultimos_cuatro"].strip() if row["ultimos_cuatro"] else None,
        "mes_expiracion": row["mes_expiracion"],
        "anio_expiracion": row["anio_expiracion"],
        "predeterminado": row["es_predeterminado"],
        "estado": row["estado"],
    }


def _validate_expiration(month: int, year: int) -> None:
    if not 1 <= month <= 12 or (year, month) < (date.today().year, date.today().month):
        raise UnprocessableError(
            "PAYMENT_EXPIRATION_INVALID",
            "La tarjeta debe tener una fecha de expiración vigente.",
            field_errors={"expiracion": ["Ingresa una fecha futura o del mes vigente."]},
        )


async def add_payment_method(
    session: AsyncSession,
    user_id: UUID,
    gateway: PaymentGateway,
    *,
    pan: str,
    cvc: str,
    month: int,
    year: int,
    method_type: str,
) -> list[dict[str, object]]:
    await _lock_account(session, user_id)
    _validate_expiration(month, year)
    tokenized = await gateway.tokenize_card(
        pan=pan, cvc=cvc, expiration_month=month, expiration_year=year
    )
    is_default = not bool(
        await session.scalar(
            text(
                "SELECT true FROM public.metodo_pago WHERE usuario_id=:id "
                "AND estado='ACTIVO' LIMIT 1"
            ),
            {"id": user_id},
        )
    )
    await session.execute(
        text(
            "INSERT INTO public.metodo_pago (usuario_id,proveedor,token_proveedor,tipo,marca,"
            "ultimos_cuatro,mes_expiracion,anio_expiracion,es_predeterminado,estado) "
            "VALUES (:user,'SAFE_MOCK',:token,:type,:brand,:last_four,:month,:year,"
            ":default,'ACTIVO')"
        ),
        {
            "user": user_id,
            "token": tokenized.provider_token,
            "type": method_type,
            "brand": tokenized.brand,
            "last_four": tokenized.last_four,
            "month": month,
            "year": year,
            "default": is_default,
        },
    )
    return await list_payment_methods(session, user_id)


async def set_default_payment_method(
    session: AsyncSession, user_id: UUID, method_id: UUID
) -> list[dict[str, object]]:
    await _lock_account(session, user_id)
    owned = await session.scalar(
        text(
            "SELECT true FROM public.metodo_pago WHERE metodo_pago_id=:method AND usuario_id=:user "
            "AND estado='ACTIVO'"
        ),
        {"method": method_id, "user": user_id},
    )
    if not owned:
        raise NotFoundError("PAYMENT_METHOD_NOT_FOUND", "No encontramos ese método de pago.")
    await session.execute(
        text(
            "UPDATE public.metodo_pago SET es_predeterminado=false WHERE usuario_id=:user "
            "AND estado='ACTIVO' AND es_predeterminado"
        ),
        {"user": user_id},
    )
    await session.execute(
        text("UPDATE public.metodo_pago SET es_predeterminado=true WHERE metodo_pago_id=:method"),
        {"method": method_id},
    )
    return await list_payment_methods(session, user_id)


async def update_payment_method_expiration(
    session: AsyncSession, user_id: UUID, method_id: UUID, month: int, year: int
) -> list[dict[str, object]]:
    await _lock_account(session, user_id)
    _validate_expiration(month, year)
    result = await session.execute(
        text(
            "UPDATE public.metodo_pago SET mes_expiracion=:month,anio_expiracion=:year "
            "WHERE metodo_pago_id=:method AND usuario_id=:user AND estado='ACTIVO' "
            "RETURNING metodo_pago_id"
        ),
        {"month": month, "year": year, "method": method_id, "user": user_id},
    )
    if result.scalar_one_or_none() is None:
        raise NotFoundError("PAYMENT_METHOD_NOT_FOUND", "No encontramos ese método de pago.")
    return await list_payment_methods(session, user_id)


async def delete_payment_method(
    session: AsyncSession, user_id: UUID, method_id: UUID
) -> list[dict[str, object]]:
    await _lock_account(session, user_id)
    selected = (
        (
            await session.execute(
                text(
                    "SELECT es_predeterminado FROM public.metodo_pago WHERE metodo_pago_id=:method "
                    "AND usuario_id=:user AND estado='ACTIVO' FOR UPDATE"
                ),
                {"method": method_id, "user": user_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if selected is None:
        raise NotFoundError("PAYMENT_METHOD_NOT_FOUND", "No encontramos ese método de pago.")
    active_count = await session.scalar(
        text("SELECT count(*) FROM public.metodo_pago WHERE usuario_id=:user AND estado='ACTIVO'"),
        {"user": user_id},
    )
    if int(active_count or 0) <= 1:
        raise ConflictError(
            "LAST_PAYMENT_METHOD", "Agrega otro método de pago antes de eliminar este."
        )
    await session.execute(
        text(
            "UPDATE public.metodo_pago SET estado='ELIMINADO',es_predeterminado=false,"
            "token_proveedor='' "
            "WHERE metodo_pago_id=:method"
        ),
        {"method": method_id},
    )
    await session.execute(
        text(
            "UPDATE public.suscripcion SET metodo_pago_id=NULL "
            "WHERE usuario_id=:user AND metodo_pago_id=:method"
        ),
        {"user": user_id, "method": method_id},
    )
    if selected["es_predeterminado"]:
        next_id = await session.scalar(
            text(
                "SELECT metodo_pago_id FROM public.metodo_pago WHERE usuario_id=:user "
                "AND estado='ACTIVO' ORDER BY created_at,metodo_pago_id LIMIT 1"
            ),
            {"user": user_id},
        )
        if next_id is not None:
            await session.execute(
                text(
                    "UPDATE public.metodo_pago SET es_predeterminado=true WHERE metodo_pago_id=:id"
                ),
                {"id": next_id},
            )
    return await list_payment_methods(session, user_id)
