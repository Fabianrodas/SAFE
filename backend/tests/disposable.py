"""Única política sobre qué base pueden borrar o sembrar las pruebas.

Solo se admiten bases cuyo nombre termina en `_test` (en local, `safe_test`).
Se comprueba el nombre de la URL antes de conectar y `current_database()` antes
de cualquier DDL, para que cruzar variables nunca llegue a tocar `safe_dev`.
"""

from sqlalchemy import Connection, text
from sqlalchemy.engine import make_url

DISPOSABLE_SUFFIX = "_test"


def require_disposable_name(database: str | None) -> None:
    if not database or not database.endswith(DISPOSABLE_SUFFIX):
        raise RuntimeError(
            f"Las pruebas solo pueden usar una base desechable (*{DISPOSABLE_SUFFIX}); "
            f"se recibió {database or 'una URL sin base'}."
        )


def require_disposable_url(url: str) -> None:
    require_disposable_name(make_url(url).database)


def require_disposable_connection(connection: Connection) -> None:
    require_disposable_name(connection.scalar(text("SELECT current_database()")))
