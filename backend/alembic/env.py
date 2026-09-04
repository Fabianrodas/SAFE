"""Entorno Alembic de SAFE.

La URL sale de `Settings` (nunca del `alembic.ini`), en su forma sincrónica
con psycopg, salvo que quien invoque pase `sqlalchemy.url` explícitamente, que
es lo que hacen los tests contra la base desechable.
"""

from logging.config import fileConfig
from typing import Literal

from alembic import context
from sqlalchemy import engine_from_config, pool
from sqlalchemy.sql.schema import SchemaItem

from app.core.config import Settings
from app.db.base import Base

config = context.config

if config.config_file_name is not None:
    # `disable_existing_loggers` por omisión es True y apagaría los loggers de
    # la aplicación cuando Alembic corre en el mismo proceso.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def resolve_url() -> str:
    configured = config.get_main_option("sqlalchemy.url", default=None)
    if configured:
        return configured
    return Settings().sync_database_url()


IncludeObjectType = Literal[
    "schema",
    "table",
    "column",
    "index",
    "unique_constraint",
    "foreign_key_constraint",
    "check_constraint",
]


def include_object(
    obj: SchemaItem,
    name: str | None,
    type_: IncludeObjectType,
    reflected: bool,
    compare_to: SchemaItem | None,
) -> bool:
    """Impide que `--autogenerate` proponga borrar el esquema heredado.

    Mientras los modelos ORM se agregan módulo por módulo, `Base.metadata` solo
    conoce una parte de las 58 tablas del baseline. Sin este filtro, Alembic
    interpretaría el resto como tablas sobrantes y generaría `DROP TABLE`.
    """
    if type_ != "table":
        return True
    return name in target_metadata.tables


def run_migrations_offline() -> None:
    context.configure(
        url=resolve_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        include_object=include_object,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = resolve_url()

    connectable = engine_from_config(section, prefix="sqlalchemy.", poolclass=pool.NullPool)

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            include_object=include_object,
        )
        with context.begin_transaction():
            context.run_migrations()

    connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
