"""Baseline: esquema heredado de SAFE importado una única vez.

El SQL de `alembic/baseline/safe_baseline_schema.sql` es un `pg_dump
--schema-only` de la base heredada `safe_db`, sin dueños, privilegios ni
metacomandos de psql. A partir de esta revisión, Alembic es la única fuente de
evolución del esquema: el dump ya no se edita para migrar.

Revision ID: 0001_safe_baseline
Revises: None
"""

from collections.abc import Sequence
from pathlib import Path

from alembic import op
from sqlalchemy import Connection

from app.core.config import Settings

revision: str = "0001_safe_baseline"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BASELINE_SQL = Path(__file__).resolve().parents[1] / "baseline" / "safe_baseline_schema.sql"


def run_script(bind: Connection, sql: str) -> None:
    """Ejecuta SQL crudo sin interpretación de placeholders.

    psycopg trata `%` como marcador de parámetro cuando recibe una lista de
    parámetros, y el dump contiene `%` literales (índices parciales, cuerpos de
    funciones). Ejecutar sobre el cursor del driver sin parámetros evita el
    error `incomplete placeholder` sin tener que reescribir el dump.
    """
    with bind.connection.driver_connection.cursor() as cursor:  # type: ignore[union-attr]
        cursor.execute(sql)


def upgrade() -> None:
    bind = op.get_bind()
    run_script(bind, BASELINE_SQL.read_text(encoding="utf-8"))
    # El dump vacía `search_path`; sin restaurarlo, Alembic no encuentra
    # `alembic_version` al escribir la revisión aplicada.
    run_script(bind, "SELECT pg_catalog.set_config('search_path', 'public', false)")


def downgrade() -> None:
    """Revertir el baseline destruye el esquema completo.

    Es irreversible en el sentido de la política de migraciones: solo se
    permite fuera de producción, donde la base es desechable.
    """
    settings = Settings()
    if settings.is_production:
        raise RuntimeError(
            "downgrade del baseline bloqueado en producción: destruiría el esquema completo"
        )

    bind = op.get_bind()
    run_script(bind, "DROP SCHEMA IF EXISTS public CASCADE")
    run_script(bind, "CREATE SCHEMA public")
    run_script(bind, "SELECT pg_catalog.set_config('search_path', 'public', false)")
    # Al borrar el esquema se va también `alembic_version`, y Alembic todavía
    # tiene que registrar el downgrade. Se reconstruye igual que la crea Alembic
    # y con la revisión vigente, para que su propio DELETE encuentre la fila.
    run_script(
        bind,
        "CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL "
        "CONSTRAINT alembic_version_pkc PRIMARY KEY)",
    )
    bind.exec_driver_sql("INSERT INTO alembic_version (version_num) VALUES (%s)", (revision,))
