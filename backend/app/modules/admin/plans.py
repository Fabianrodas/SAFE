"""Transactional plan catalog use cases for the administrator portal."""

import re
from decimal import Decimal
from typing import TypedDict, cast
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change
from app.core.errors import ConflictError, NotFoundError, UnprocessableError
from app.modules.admin.plan_schemas import AdminPlanWrite


class PlanValues(TypedDict):
    codigo: str
    nombre: str
    descripcion: str | None
    precio_mensual: Decimal
    moneda: str
    dias_prueba: int
    nivel_soporte: str | None
    renovacion_automatica_default: bool
    orden_visualizacion: int
    activo: bool
    disponible_venta: bool
    modules: list[str]
    limits: dict[str, int]


_LIMIT_CODES = frozenset(
    {
        "EMPRESAS",
        "SIMULACIONES_MENSUALES",
        "CONTACTOS_MENSUALES",
        "INFORMES_MENSUALES",
    }
)
_PLAN_CODE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{1,49}$")
_CONTRACT_FIELDS = frozenset(
    {
        "codigo",
        "precio_mensual",
        "moneda",
        "dias_prueba",
        "nivel_soporte",
        "renovacion_automatica_default",
        "activo",
        "modules",
        "limits",
    }
)

_LIST_PLANS = text("SELECT * FROM public.plan ORDER BY orden_visualizacion,codigo")
_PLAN_USAGE = text(
    """
    SELECT
      (SELECT count(DISTINCT s.usuario_id)
       FROM public.suscripcion s
       WHERE s.plan_id=p.plan_id OR s.proximo_plan_id=p.plan_id OR EXISTS (
         SELECT 1 FROM public.pago payment
         WHERE payment.suscripcion_id=s.suscripcion_id AND payment.plan_id=p.plan_id
       )) AS users,
      (SELECT count(*) FROM public.suscripcion s
       WHERE (s.plan_id=p.plan_id AND s.estado IN ('PRUEBA','ACTIVA','CANCELADA','SUSPENDIDA')
              AND s.fecha_inicio<=CURRENT_DATE
              AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE))
          OR (s.proximo_plan_id=p.plan_id AND s.estado IN ('PRUEBA','ACTIVA')
              AND s.fecha_inicio<=CURRENT_DATE
              AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE))) AS protected_subscriptions,
      (SELECT count(DISTINCT s.usuario_id) FROM public.suscripcion s
       WHERE s.plan_id=p.plan_id AND s.estado='ACTIVA' AND s.fecha_inicio<=CURRENT_DATE
         AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)) AS current_users,
      (SELECT count(DISTINCT s.suscripcion_id) FROM public.suscripcion s
       WHERE s.plan_id=p.plan_id AND s.estado='ACTIVA' AND s.fecha_inicio<=CURRENT_DATE
         AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)) AS current_subscriptions,
      (SELECT count(DISTINCT s.usuario_id) FROM public.suscripcion s
       WHERE s.plan_id=p.plan_id AND s.estado='PRUEBA' AND s.fecha_inicio<=CURRENT_DATE
         AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)) AS trial_users,
      (SELECT count(DISTINCT s.suscripcion_id) FROM public.suscripcion s
       WHERE s.plan_id=p.plan_id AND s.estado='PRUEBA' AND s.fecha_inicio<=CURRENT_DATE
         AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)) AS trial_subscriptions,
      (SELECT count(DISTINCT s.usuario_id) FROM public.suscripcion s
       WHERE s.proximo_plan_id=p.plan_id AND s.estado IN ('PRUEBA','ACTIVA')
         AND s.fecha_inicio<=CURRENT_DATE AND s.cambio_plan_efectivo_en>CURRENT_DATE
         AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)) AS scheduled_users,
      (SELECT count(DISTINCT s.suscripcion_id) FROM public.suscripcion s
       WHERE s.proximo_plan_id=p.plan_id AND s.estado IN ('PRUEBA','ACTIVA')
         AND s.fecha_inicio<=CURRENT_DATE AND s.cambio_plan_efectivo_en>CURRENT_DATE
         AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)) AS scheduled_subscriptions,
      (SELECT count(DISTINCT s.usuario_id) FROM public.suscripcion s
       WHERE (s.plan_id=p.plan_id OR s.proximo_plan_id=p.plan_id OR EXISTS (
         SELECT 1 FROM public.pago history_payment
         WHERE history_payment.suscripcion_id=s.suscripcion_id
           AND history_payment.plan_id=p.plan_id
       ))
       AND NOT EXISTS (SELECT 1 FROM public.suscripcion current_sub
         WHERE current_sub.usuario_id=s.usuario_id AND current_sub.plan_id=p.plan_id
           AND current_sub.estado IN ('ACTIVA','PRUEBA')
           AND current_sub.fecha_inicio<=CURRENT_DATE
           AND (current_sub.fecha_fin IS NULL OR current_sub.fecha_fin>=CURRENT_DATE))
       AND NOT EXISTS (SELECT 1 FROM public.suscripcion scheduled_sub
         WHERE scheduled_sub.usuario_id=s.usuario_id AND scheduled_sub.proximo_plan_id=p.plan_id
           AND scheduled_sub.estado IN ('PRUEBA','ACTIVA')
           AND scheduled_sub.cambio_plan_efectivo_en>CURRENT_DATE
           AND scheduled_sub.fecha_inicio<=CURRENT_DATE
           AND (scheduled_sub.fecha_fin IS NULL OR scheduled_sub.fecha_fin>=CURRENT_DATE)))
         AS historical_users,
      (SELECT count(*) FROM public.pago payment
       WHERE payment.plan_id=p.plan_id AND payment.tipo_pago='SUSCRIPCION'
         AND payment.estado='PENDIENTE') AS pending_payments
    FROM public.plan p WHERE p.plan_id=:id
    """
)
_LIST_MODULES = text(
    "SELECT codigo,nombre,descripcion FROM public.modulo WHERE activo ORDER BY codigo"
)
_LIST_ROLES = text(
    """
    SELECT r.codigo,r.nombre,
      coalesce(array_agg(DISTINCT p.codigo ORDER BY p.codigo)
        FILTER (WHERE p.permiso_id IS NOT NULL),'{}') AS permissions
    FROM public.rol r
    LEFT JOIN public.rol_permiso rp ON rp.rol_id=r.rol_id
    LEFT JOIN public.permiso p ON p.permiso_id=rp.permiso_id AND p.activo
    WHERE r.activo
    GROUP BY r.rol_id,r.codigo,r.nombre
    ORDER BY r.codigo
    """
)
_LOCK_PLAN = text("SELECT * FROM public.plan WHERE plan_id=:id FOR UPDATE")
_GET_PLAN = text("SELECT * FROM public.plan WHERE plan_id=:id")
_GET_PLAN_BY_CODE = text("SELECT plan_id FROM public.plan WHERE codigo=:code")
_PLAN_MODULES = text(
    "SELECT m.codigo FROM public.plan_modulo pm "
    "JOIN public.modulo m USING(modulo_id) "
    "WHERE pm.plan_id=:id AND pm.habilitado AND m.activo ORDER BY m.codigo"
)
_PLAN_LIMITS = text(
    "SELECT tipo_limite,valor_limite FROM public.plan_limite "
    "WHERE plan_id=:id AND activo ORDER BY tipo_limite"
)
_ACTIVE_MODULES = text("SELECT codigo FROM public.modulo WHERE activo")
_PROTECTED_USAGE = text(
    """
    SELECT
      EXISTS (
        SELECT 1 FROM public.suscripcion s
        WHERE s.plan_id=:id AND s.estado IN ('PRUEBA','ACTIVA','CANCELADA','SUSPENDIDA')
          AND s.fecha_inicio<=CURRENT_DATE
          AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)
      ) OR EXISTS (
        SELECT 1 FROM public.suscripcion s
        WHERE s.proximo_plan_id=:id AND s.estado IN ('PRUEBA','ACTIVA')
          AND s.fecha_inicio<=CURRENT_DATE
          AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)
      ) AS has_protected_subscription,
      EXISTS (
        SELECT 1 FROM public.pago payment
        WHERE payment.plan_id=:id AND payment.tipo_pago='SUSCRIPCION'
          AND payment.estado='PENDIENTE'
      ) AS has_pending_payment
    """
)
_DELETE_REFERENCES = text(
    """
    SELECT EXISTS (
      SELECT 1 FROM public.suscripcion s
      WHERE s.plan_id=:id OR s.proximo_plan_id=:id
    ) OR EXISTS (SELECT 1 FROM public.pago p WHERE p.plan_id=:id) AS referenced
    """
)


def _code(payload: AdminPlanWrite) -> str:
    code = payload.codigo.strip().upper()
    if not _PLAN_CODE.fullmatch(code):
        raise UnprocessableError(
            "ADMIN_PLAN_CODE_INVALID",
            "El código solo admite letras, números, guion y guion bajo.",
            field_errors={"codigo": ["Formato inválido."]},
        )
    return code


def _payload_values(payload: AdminPlanWrite) -> PlanValues:
    values = cast(PlanValues, payload.model_dump())
    values["codigo"] = _code(payload)
    values["nombre"] = payload.nombre.strip()
    values["descripcion"] = payload.descripcion.strip() if payload.descripcion else None
    values["nivel_soporte"] = payload.nivel_soporte.strip() if payload.nivel_soporte else None
    if not values["nombre"]:
        raise UnprocessableError(
            "ADMIN_PLAN_NAME_INVALID",
            "El nombre del plan es obligatorio.",
            field_errors={"nombre": ["El nombre es obligatorio."]},
        )
    if payload.moneda != "USD":
        raise UnprocessableError(
            "ADMIN_PLAN_CURRENCY_INVALID",
            "Los planes deben expresarse en USD.",
            field_errors={"moneda": ["La moneda permitida es USD."]},
        )
    if set(payload.limits) != _LIMIT_CODES or any(value < 0 for value in payload.limits.values()):
        raise UnprocessableError(
            "ADMIN_PLAN_LIMIT_INVALID",
            "Configura exactamente los cuatro límites permitidos con valores no negativos.",
            field_errors={"limits": ["Los códigos o valores de límites no son válidos."]},
        )
    if not payload.modules or len(set(payload.modules)) != len(payload.modules):
        raise UnprocessableError(
            "ADMIN_PLAN_MODULE_INVALID",
            "Selecciona módulos activos sin repetir.",
            field_errors={"modules": ["La selección de módulos no es válida."]},
        )
    values["limits"] = dict(sorted(payload.limits.items()))
    values["modules"] = sorted(payload.modules)
    return values


async def _validate_modules(session: AsyncSession, modules: list[str]) -> None:
    active = set((await session.scalars(_ACTIVE_MODULES)).all())
    if set(modules) - active:
        raise UnprocessableError(
            "ADMIN_PLAN_MODULE_INVALID",
            "Uno o más módulos no existen o están inactivos.",
            field_errors={"modules": ["Selecciona módulos activos del catálogo."]},
        )


async def _load_aggregate(session: AsyncSession, plan_id: UUID) -> dict[str, object]:
    row = (await session.execute(_GET_PLAN, {"id": plan_id})).mappings().one_or_none()
    if row is None:
        raise NotFoundError("ADMIN_PLAN_NOT_FOUND", "No encontramos el plan solicitado.")
    modules = list((await session.scalars(_PLAN_MODULES, {"id": plan_id})).all())
    limit_rows = (await session.execute(_PLAN_LIMITS, {"id": plan_id})).all()
    usage = (await session.execute(_PLAN_USAGE, {"id": plan_id})).mappings().one()
    return {
        "id": str(row["plan_id"]),
        "codigo": row["codigo"],
        "nombre": row["nombre"],
        "descripcion": row["descripcion"] or "",
        "precio_mensual": f"{Decimal(row['precio_mensual']):.2f}",
        "moneda": row["moneda"].strip(),
        "dias_prueba": int(row["dias_prueba"]),
        "nivel_soporte": row["nivel_soporte"] or "",
        "renovacion_automatica_default": bool(row["renovacion_automatica_default"]),
        "orden_visualizacion": int(row["orden_visualizacion"]),
        "activo": bool(row["activo"]),
        "disponible_venta": bool(row["disponible_venta"]),
        "disponible_comercialmente": bool(row["activo"] and row["disponible_venta"]),
        "updated_at": row["updated_at"],
        "users": int(usage["users"]),
        "suscripciones_protegidas": int(usage["protected_subscriptions"]),
        "current_users": int(usage["current_users"]),
        "current_subscriptions": int(usage["current_subscriptions"]),
        "trial_users": int(usage["trial_users"]),
        "trial_subscriptions": int(usage["trial_subscriptions"]),
        "scheduled_users": int(usage["scheduled_users"]),
        "scheduled_subscriptions": int(usage["scheduled_subscriptions"]),
        "historical_users": int(usage["historical_users"]),
        "pagos_pendientes": int(usage["pending_payments"]),
        "modules": modules,
        "limits": {str(code): int(value) for code, value in limit_rows},
    }


def _audit_snapshot(aggregate: dict[str, object]) -> dict[str, object]:
    return {
        key: aggregate[key]
        for key in (
            "codigo",
            "nombre",
            "descripcion",
            "precio_mensual",
            "moneda",
            "dias_prueba",
            "nivel_soporte",
            "renovacion_automatica_default",
            "orden_visualizacion",
            "activo",
            "disponible_venta",
            "modules",
            "limits",
        )
    }


async def list_admin_plans(session: AsyncSession) -> dict[str, object]:
    rows = (await session.execute(_LIST_PLANS)).mappings().all()
    items: list[dict[str, object]] = []
    for row in rows:
        items.append(await _load_aggregate(session, row["plan_id"]))
    modules = [dict(row) for row in (await session.execute(_LIST_MODULES)).mappings().all()]
    accounts_with_plan = int(
        await session.scalar(text("SELECT count(DISTINCT usuario_id) FROM public.suscripcion")) or 0
    )
    return {"items": items, "modules": modules, "accounts_with_plan": accounts_with_plan}


async def list_role_permissions(session: AsyncSession) -> dict[str, object]:
    roles = [dict(row) for row in (await session.execute(_LIST_ROLES)).mappings().all()]
    return {"roles": roles}


async def _replace_children(session: AsyncSession, plan_id: UUID, values: PlanValues) -> None:
    await session.execute(text("DELETE FROM public.plan_modulo WHERE plan_id=:id"), {"id": plan_id})
    await session.execute(text("DELETE FROM public.plan_limite WHERE plan_id=:id"), {"id": plan_id})
    for module_code in values["modules"]:
        await session.execute(
            text(
                "INSERT INTO public.plan_modulo (plan_id,modulo_id,habilitado) "
                "SELECT :id,modulo_id,true FROM public.modulo "
                "WHERE codigo=:code AND activo"
            ),
            {"id": plan_id, "code": module_code},
        )
    for limit_code, limit_value in values["limits"].items():
        await session.execute(
            text(
                "INSERT INTO public.plan_limite "
                "(plan_id,tipo_limite,valor_limite,activo) VALUES (:id,:code,:value,true)"
            ),
            {"id": plan_id, "code": limit_code, "value": limit_value},
        )


async def create_admin_plan(
    session: AsyncSession, payload: AdminPlanWrite, *, actor_id: UUID
) -> dict[str, object]:
    values = _payload_values(payload)
    await _validate_modules(session, values["modules"])
    plan_id = uuid4()
    existing = await session.scalar(_GET_PLAN_BY_CODE, {"code": values["codigo"]})
    if existing is not None:
        raise ConflictError("ADMIN_PLAN_CODE_EXISTS", "Ya existe un plan con ese código.")
    try:
        inserted = await session.scalar(
            text(
                "INSERT INTO public.plan "
                "(plan_id,codigo,nombre,descripcion,precio_mensual,moneda,dias_prueba,"
                "nivel_soporte,renovacion_automatica_default,orden_visualizacion,activo,"
                "disponible_venta,created_by,updated_by) VALUES "
                "(:id,:codigo,:nombre,:descripcion,:precio,:moneda,:trial,:support,:renewal,"
                ":ordering,:active,:sale,:actor,:actor) "
                "ON CONFLICT (codigo) DO NOTHING RETURNING plan_id"
            ),
            {
                "id": plan_id,
                "codigo": values["codigo"],
                "nombre": values["nombre"],
                "descripcion": values["descripcion"],
                "precio": values["precio_mensual"],
                "moneda": values["moneda"],
                "trial": values["dias_prueba"],
                "support": values["nivel_soporte"],
                "renewal": values["renovacion_automatica_default"],
                "ordering": values["orden_visualizacion"],
                "active": values["activo"],
                "sale": values["disponible_venta"],
                "actor": actor_id,
            },
        )
    except IntegrityError as exc:
        raise ConflictError("ADMIN_PLAN_CODE_EXISTS", "Ya existe un plan con ese código.") from exc
    if inserted is None:
        raise ConflictError("ADMIN_PLAN_CODE_EXISTS", "Ya existe un plan con ese código.")
    plan_id = inserted
    await _replace_children(session, plan_id, values)
    aggregate = await _load_aggregate(session, plan_id)
    await record_change(
        session,
        table="plan",
        record_id=plan_id,
        action="INSERT",
        after=_audit_snapshot(aggregate),
        actor_id=actor_id,
    )
    return aggregate


async def _plan_is_in_use(session: AsyncSession, plan_id: UUID) -> bool:
    usage = (await session.execute(_PROTECTED_USAGE, {"id": plan_id})).mappings().one()
    return bool(usage["has_protected_subscription"] or usage["has_pending_payment"])


async def update_admin_plan(
    session: AsyncSession,
    plan_id: UUID,
    payload: AdminPlanWrite,
    *,
    actor_id: UUID,
) -> dict[str, object]:
    row = (await session.execute(_LOCK_PLAN, {"id": plan_id})).mappings().one_or_none()
    if row is None:
        raise NotFoundError("ADMIN_PLAN_NOT_FOUND", "No encontramos el plan solicitado.")
    before = await _load_aggregate(session, plan_id)
    values = _payload_values(payload)
    await _validate_modules(session, values["modules"])
    if row["codigo"] == "ESENCIAL" and values["codigo"] != "ESENCIAL":
        raise ConflictError("ADMIN_PLAN_CODE_PROTECTED", "El código ESENCIAL está reservado.")
    existing_id = await session.scalar(_GET_PLAN_BY_CODE, {"code": values["codigo"]})
    if existing_id is not None and existing_id != plan_id:
        raise ConflictError("ADMIN_PLAN_CODE_EXISTS", "Ya existe un plan con ese código.")
    requested_values = cast(dict[str, object], values)
    requested_contract = {key: requested_values[key] for key in _CONTRACT_FIELDS}
    current_contract = {key: before[key] for key in _CONTRACT_FIELDS}
    requested_contract["precio_mensual"] = f"{Decimal(values['precio_mensual']):.2f}"
    if requested_contract != current_contract and await _plan_is_in_use(session, plan_id):
        raise ConflictError(
            "ADMIN_PLAN_TERMS_LOCKED",
            "No se pueden cambiar las condiciones mientras existan suscripciones o pagos vigentes.",
        )
    try:
        await session.execute(
            text(
                "UPDATE public.plan SET codigo=:codigo,nombre=:nombre,descripcion=:description,"
                "precio_mensual=:price,moneda=:currency,dias_prueba=:trial,nivel_soporte=:support,"
                "renovacion_automatica_default=:renewal,orden_visualizacion=:ordering,"
                "activo=:active,disponible_venta=:sale,updated_by=:actor,updated_at=now() "
                "WHERE plan_id=:id"
            ),
            {
                "id": plan_id,
                "codigo": values["codigo"],
                "nombre": values["nombre"],
                "description": values["descripcion"],
                "price": values["precio_mensual"],
                "currency": values["moneda"],
                "trial": values["dias_prueba"],
                "support": values["nivel_soporte"],
                "renewal": values["renovacion_automatica_default"],
                "ordering": values["orden_visualizacion"],
                "active": values["activo"],
                "sale": values["disponible_venta"],
                "actor": actor_id,
            },
        )
    except IntegrityError as exc:
        raise ConflictError("ADMIN_PLAN_CODE_EXISTS", "Ya existe un plan con ese código.") from exc
    await _replace_children(session, plan_id, values)
    after = await _load_aggregate(session, plan_id)
    await record_change(
        session,
        table="plan",
        record_id=plan_id,
        action="UPDATE",
        before=_audit_snapshot(before),
        after=_audit_snapshot(after),
        actor_id=actor_id,
    )
    return after


async def delete_admin_plan(session: AsyncSession, plan_id: UUID, *, actor_id: UUID) -> None:
    row = (await session.execute(_LOCK_PLAN, {"id": plan_id})).mappings().one_or_none()
    if row is None:
        raise NotFoundError("ADMIN_PLAN_NOT_FOUND", "No encontramos el plan solicitado.")
    if row["codigo"] == "ESENCIAL":
        raise ConflictError("ADMIN_PLAN_DELETE_PROTECTED", "El plan ESENCIAL no se puede eliminar.")
    referenced = await session.scalar(_DELETE_REFERENCES, {"id": plan_id})
    if referenced:
        raise ConflictError(
            "ADMIN_PLAN_DELETE_PROTECTED",
            "No se puede eliminar un plan con historial de suscripciones o pagos.",
        )
    before = await _load_aggregate(session, plan_id)
    await session.execute(text("DELETE FROM public.plan_modulo WHERE plan_id=:id"), {"id": plan_id})
    await session.execute(text("DELETE FROM public.plan_limite WHERE plan_id=:id"), {"id": plan_id})
    await session.execute(text("DELETE FROM public.plan WHERE plan_id=:id"), {"id": plan_id})
    await record_change(
        session,
        table="plan",
        record_id=plan_id,
        action="DELETE",
        before=_audit_snapshot(before),
        actor_id=actor_id,
    )
