"""Guardas de downgrade: una migración no borra datos que solo existen en su versión.

Para aceptar la pérdida a propósito: `alembic -x allow_data_loss=1 downgrade <rev>`.
"""

from alembic import context, op
from sqlalchemy import text


def _data_loss_allowed() -> bool:
    config = op.get_context().config
    if config is not None and config.attributes.get("allow_data_loss"):
        return True
    return context.get_x_argument(as_dictionary=True).get("allow_data_loss") == "1"


def refuse_downgrade_if(table: str, condition: str = "TRUE") -> None:
    """Aborta el downgrade si alguna fila de `table` cumple `condition` (SQL fijo)."""
    if _data_loss_allowed():
        return
    found = op.get_bind().scalar(
        text(f"SELECT EXISTS (SELECT 1 FROM public.{table} WHERE {condition})")  # noqa: S608
    )
    if found:
        raise RuntimeError(
            f"Cannot downgrade: public.{table} has data that this downgrade would destroy"
            " (use -x allow_data_loss=1 to accept it)"
        )
