"""Auditoría transversal sobre las tablas heredadas.

`auditoria_cambio` guarda el antes/después de un cambio y `log_sistema` guarda
acciones del sistema. Las dos tienen trigger append-only en la base: una vez
escrita, una fila no se puede modificar.

Se escriben con la **misma sesión** que el cambio que describen, así que
comparten transacción: si el cambio se deshace, su auditoría también. Una
auditoría que sobrevive a un rollback es un testigo falso.

Los valores pasan por `redact` antes de guardarse: una tabla de auditoría es un
objetivo atractivo y no tiene por qué contener credenciales.
"""

import ipaddress
import uuid
from typing import Literal

from sqlalchemy import bindparam, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redaction import redact

AuditAction = Literal["INSERT", "UPDATE", "DELETE"]

AuditValues = dict[str, object]

# Mismo invariante que el CHECK `ck_auditoria_valores` de la base, pero con un
# error legible antes de llegar al driver.
_REQUIRED_VALUES: dict[AuditAction, tuple[bool, bool]] = {
    "INSERT": (False, True),
    "UPDATE": (True, True),
    "DELETE": (True, False),
}

_INSERT_AUDIT = text(
    """
    INSERT INTO public.auditoria_cambio
        (usuario_id, tabla_afectada, registro_id, accion, valores_anteriores, valores_nuevos)
    VALUES
        (:usuario_id, :tabla_afectada, :registro_id, :accion, :valores_anteriores, :valores_nuevos)
    """
).bindparams(
    bindparam("valores_anteriores", type_=JSONB),
    bindparam("valores_nuevos", type_=JSONB),
)

_INSERT_SYSTEM_LOG = text(
    """
    INSERT INTO public.log_sistema (usuario_id, correo_usuario, direccion_ip, accion, modulo)
    VALUES (:usuario_id, :correo_usuario, CAST(:direccion_ip AS inet), :accion, :modulo)
    """
)


def _validate(
    action: str, before: AuditValues | None, after: AuditValues | None
) -> tuple[bool, bool]:
    if action not in _REQUIRED_VALUES:
        raise ValueError(
            f"acción de auditoría no soportada: {action!r}; use INSERT, UPDATE o DELETE"
        )
    needs_before, needs_after = _REQUIRED_VALUES[action]
    if needs_before and before is None:
        raise ValueError(f"{action} en auditoría requiere los valores anteriores")
    if not needs_before and before is not None:
        raise ValueError(f"{action} en auditoría no admite valores anteriores")
    if needs_after and after is None:
        raise ValueError(f"{action} en auditoría requiere los valores nuevos")
    if not needs_after and after is not None:
        raise ValueError(f"{action} en auditoría no admite valores nuevos")
    return needs_before, needs_after


def _parse_ip(ip: str | None) -> str | None:
    """Valida la IP y la devuelve como texto para que PostgreSQL la interprete.

    Se pasa como texto con `CAST(... AS inet)` para que la interpretación no
    dependa de cómo cada driver codifique un objeto `ipaddress`.
    """
    if ip is None:
        return None
    try:
        return str(ipaddress.ip_address(ip))
    except ValueError as exc:
        raise ValueError(f"dirección IP inválida para el registro de sistema: {ip!r}") from exc


async def record_change(
    session: AsyncSession,
    *,
    table: str,
    record_id: uuid.UUID,
    action: AuditAction,
    before: AuditValues | None = None,
    after: AuditValues | None = None,
    actor_id: uuid.UUID | None = None,
) -> None:
    """Registra un cambio en `auditoria_cambio` dentro de la transacción en curso."""
    _validate(action, before, after)

    await session.execute(
        _INSERT_AUDIT,
        {
            "usuario_id": actor_id,
            "tabla_afectada": table,
            "registro_id": record_id,
            "accion": action,
            "valores_anteriores": None if before is None else redact(before),
            "valores_nuevos": None if after is None else redact(after),
        },
    )


async def record_system_log(
    session: AsyncSession,
    *,
    action: str,
    module: str,
    actor_id: uuid.UUID | None = None,
    actor_email: str | None = None,
    ip: str | None = None,
) -> None:
    """Registra una acción del sistema en `log_sistema`.

    El actor puede ser desconocido: un intento de login fallido se registra sin
    usuario, y eso es precisamente lo que hay que poder investigar después.

    La IP se valida antes de guardarla. Debe venir de la conexión, no de una
    cabecera que el cliente controla; validar impide además que una cabecera
    manipulada meta texto arbitrario en el registro de seguridad.
    """
    await session.execute(
        _INSERT_SYSTEM_LOG,
        {
            "usuario_id": actor_id,
            "correo_usuario": actor_email,
            "direccion_ip": _parse_ip(ip),
            "accion": action,
            "modulo": module,
        },
    )
