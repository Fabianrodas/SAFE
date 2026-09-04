"""Base declarativa con nombres de constraint estables.

La convención reproduce la del esquema heredado (`fk_`, `ck_`, `idx_`,
`<tabla>_pkey`) para que las migraciones futuras no renombren en masa lo que
la base ya tiene.
"""

from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

NAMING_CONVENTION = {
    "pk": "%(table_name)s_pkey",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s",
    "ix": "idx_%(table_name)s_%(column_0_N_name)s",
}


class Base(DeclarativeBase):
    """Ancestro de todos los modelos ORM de SAFE."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)
