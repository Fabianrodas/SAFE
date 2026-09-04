"""Auditoría: atómica con el cambio, sin datos sensibles y append-only."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_change, record_system_log

SELECT_AUDIT = text(
    """
    SELECT accion, valores_anteriores, valores_nuevos, tabla_afectada
    FROM public.auditoria_cambio
    WHERE registro_id = :registro_id
    """
)


async def limpiar_auditoria(session: AsyncSession, registro_id: uuid.UUID) -> None:
    await session.execute(
        text("DELETE FROM public.auditoria_cambio WHERE registro_id = :registro_id"),
        {"registro_id": registro_id},
    )
    await session.commit()


async def test_insert_is_recorded_with_the_new_values(db_session: AsyncSession) -> None:
    registro_id = uuid.uuid4()

    await record_change(
        db_session,
        table="empresa",
        record_id=registro_id,
        action="INSERT",
        after={"razon_social": "Ferretería El Tornillo", "ruc": "1790012345001"},
    )
    await db_session.commit()

    fila = (await db_session.execute(SELECT_AUDIT, {"registro_id": registro_id})).one()
    assert fila.accion == "INSERT"
    assert fila.tabla_afectada == "empresa"
    assert fila.valores_anteriores is None
    assert fila.valores_nuevos == {
        "razon_social": "Ferretería El Tornillo",
        "ruc": "1790012345001",
    }

    await limpiar_auditoria(db_session, registro_id)


async def test_sensitive_values_never_reach_the_audit_table(db_session: AsyncSession) -> None:
    """Una tabla de auditoría es un objetivo: no puede guardar credenciales."""
    registro_id = uuid.uuid4()

    await record_change(
        db_session,
        table="usuario",
        record_id=registro_id,
        action="UPDATE",
        before={"correo": "ana@empresa.ec", "contrasena_hash": "$argon2id$viejo"},
        after={
            "correo": "ana@empresa.ec",
            "contrasena_hash": "$argon2id$nuevo",
            "sesion": {"token_hash": "abc123"},
        },
    )
    await db_session.commit()

    fila = (await db_session.execute(SELECT_AUDIT, {"registro_id": registro_id})).one()
    assert fila.valores_anteriores == {"correo": "ana@empresa.ec", "contrasena_hash": "***"}
    assert fila.valores_nuevos == {
        "correo": "ana@empresa.ec",
        "contrasena_hash": "***",
        "sesion": {"token_hash": "***"},
    }

    await limpiar_auditoria(db_session, registro_id)


@pytest.mark.parametrize(
    ("action", "before", "after"),
    [
        ("INSERT", None, None),
        ("INSERT", {"a": 1}, {"a": 1}),
        ("UPDATE", None, {"a": 1}),
        ("UPDATE", {"a": 1}, None),
        ("DELETE", None, None),
        ("DELETE", {"a": 1}, {"a": 1}),
    ],
)
async def test_inconsistent_action_and_values_are_refused(
    db_session: AsyncSession,
    action: str,
    before: dict[str, object] | None,
    after: dict[str, object] | None,
) -> None:
    """La misma regla que impone el CHECK de la base, pero con un error legible."""
    with pytest.raises(ValueError, match=action):
        await record_change(
            db_session,
            table="empresa",
            record_id=uuid.uuid4(),
            action=action,  # type: ignore[arg-type]
            before=before,
            after=after,
        )


async def test_the_database_check_still_guards_the_table(db_session: AsyncSession) -> None:
    """Defensa en profundidad: si alguien escribe SQL a mano, la DB lo frena."""
    with pytest.raises(IntegrityError):
        await db_session.execute(
            text(
                """
                INSERT INTO public.auditoria_cambio
                    (tabla_afectada, registro_id, accion, valores_nuevos)
                VALUES ('empresa', :registro_id, 'INSERT', NULL)
                """
            ),
            {"registro_id": uuid.uuid4()},
        )
    await db_session.rollback()


async def test_an_unknown_action_is_refused(db_session: AsyncSession) -> None:
    with pytest.raises(ValueError, match="MERGE"):
        await record_change(
            db_session,
            table="empresa",
            record_id=uuid.uuid4(),
            action="MERGE",  # type: ignore[arg-type]
            after={"a": 1},
        )


async def test_audit_rolls_back_with_the_change_it_describes(db_session: AsyncSession) -> None:
    """Si el cambio se deshace, su auditoría no puede quedar como testigo falso."""
    registro_id = uuid.uuid4()

    await record_change(
        db_session,
        table="empresa",
        record_id=registro_id,
        action="DELETE",
        before={"razon_social": "Se deshizo"},
    )
    await db_session.rollback()

    filas = (await db_session.execute(SELECT_AUDIT, {"registro_id": registro_id})).all()
    assert filas == []


async def test_audit_rows_cannot_be_rewritten(db_session: AsyncSession) -> None:
    """El trigger heredado hace la tabla append-only; el backend no debe poder saltarlo."""
    registro_id = uuid.uuid4()
    await record_change(
        db_session,
        table="empresa",
        record_id=registro_id,
        action="INSERT",
        after={"razon_social": "Original"},
    )
    await db_session.commit()

    with pytest.raises(DBAPIError):
        await db_session.execute(
            text(
                """
                UPDATE public.auditoria_cambio SET accion = 'DELETE'
                WHERE registro_id = :registro_id
                """
            ),
            {"registro_id": registro_id},
        )
    await db_session.rollback()

    await limpiar_auditoria(db_session, registro_id)


async def test_system_log_records_module_action_and_ip(db_session: AsyncSession) -> None:
    accion = f"TEST_{uuid.uuid4().hex[:8]}"

    await record_system_log(
        db_session,
        action=accion,
        module="tests",
        actor_email="ana@empresa.ec",
        ip="190.15.140.20",
    )
    await db_session.commit()

    fila = (
        await db_session.execute(
            text(
                """
                -- `host()` y no `::text`: PostgreSQL 18 añade la máscara (`/32`)
                -- al castear `inet` a texto.
                SELECT accion, modulo, correo_usuario, host(direccion_ip) AS ip
                FROM public.log_sistema WHERE accion = :accion
                """
            ),
            {"accion": accion},
        )
    ).one()
    assert fila.modulo == "tests"
    assert fila.correo_usuario == "ana@empresa.ec"
    assert fila.ip == "190.15.140.20"

    await db_session.execute(
        text("DELETE FROM public.log_sistema WHERE accion = :accion"), {"accion": accion}
    )
    await db_session.commit()


async def test_system_log_accepts_an_anonymous_actor(db_session: AsyncSession) -> None:
    """Un intento de login fallido se registra sin usuario conocido."""
    accion = f"TEST_{uuid.uuid4().hex[:8]}"

    await record_system_log(db_session, action=accion, module="identity")
    await db_session.commit()

    fila = (
        await db_session.execute(
            text(
                """
                SELECT usuario_id, correo_usuario, direccion_ip
                FROM public.log_sistema WHERE accion = :accion
                """
            ),
            {"accion": accion},
        )
    ).one()
    assert fila.usuario_id is None
    assert fila.correo_usuario is None
    assert fila.direccion_ip is None

    await db_session.execute(
        text("DELETE FROM public.log_sistema WHERE accion = :accion"), {"accion": accion}
    )
    await db_session.commit()


@pytest.mark.parametrize("ip", ["no-es-ip", "999.1.1.1", "127.0.0.1; DROP TABLE", ""])
async def test_an_invalid_ip_is_refused(db_session: AsyncSession, ip: str) -> None:
    """La IP debe venir de la conexión; una cabecera manipulada no entra al registro."""
    with pytest.raises(ValueError, match="IP inválida"):
        await record_system_log(db_session, action="TEST_IP", module="tests", ip=ip)
