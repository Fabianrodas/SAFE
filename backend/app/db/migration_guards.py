"""Guardas de downgrade: una migración no borra datos que solo existen en su versión."""

from alembic import op
from sqlalchemy import text


def refuse_downgrade_if(table: str, condition: str = "TRUE") -> None:
    """Aborta el downgrade si alguna fila de `table` cumple `condition` (SQL fijo)."""
    found = op.get_bind().scalar(
        text(f"SELECT EXISTS (SELECT 1 FROM public.{table} WHERE {condition})")  # noqa: S608
    )
    if found:
        raise RuntimeError(
            f"Cannot downgrade: public.{table} has data that this downgrade would destroy"
        )
