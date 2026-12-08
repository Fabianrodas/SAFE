"""Entorno Alembic de SAFE.

La URL sale de `Settings` (nunca del `alembic.ini`), en su forma sincrónica
con psycopg, salvo que quien invoque pase `sqlalchemy.url` explícitamente, que
es lo que hacen los tests contra la base desechable.
"""

from logging.config import fileConfig

from alembic import context
from sqlalchemy import MetaData, engine_from_config, pool

from app.core.config import Settings

config = context.config

if config.config_file_name is not None:
    # `disable_existing_loggers` por omisión es True y apagaría los loggers de
    # la aplicación cuando Alembic corre en el mismo proceso.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

# El esquema vive solo en SQL (baseline + migraciones escritas a mano): no hay modelos
# ORM y --autogenerate no se usa. La metadata vacía solo aporta la convención de nombres
# que `op.create_check_constraint` y compañía aplican (`ck_<tabla>_<nombre>`), igual a la
# del esquema heredado; sin ella las restricciones nuevas cambiarían de nombre.
target_metadata = MetaData(
    naming_convention={
        "pk": "%(table_name)s_pkey",
        "uq": "uq_%(table_name)s_%(column_0_N_name)s",
        "ck": "ck_%(table_name)s_%(constraint_name)s",
        "fk": "fk_%(table_name)s_%(column_0_N_name)s",
        "ix": "idx_%(table_name)s_%(column_0_N_name)s",
    }
)


def resolve_url() -> str:
    configured = config.get_main_option("sqlalchemy.url", default=None)
    if configured:
        return configured
    return Settings().sync_database_url()


def run_migrations_offline() -> None:
    context.configure(
        url=resolve_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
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
        )
        with context.begin_transaction():
            context.run_migrations()

    connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
