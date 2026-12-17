"""Approved monthly plan prices: Esencial 9, Crecimiento 19 and Corporativo 39 USD."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0061_approved_plan_prices"
down_revision: str | None = "0060_financial_import_accounts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# (código, precio sembrado en 0007, precio aprobado)
PRICES = (("ESENCIAL", 29, 9), ("CRECIMIENTO", 59, 19), ("CORPORATIVO", 119, 39))

# Solo cambia un plan que sigue en el precio sembrado: no pisa un cambio hecho desde el Admin.
_SET_PRICE = sa.text(
    "UPDATE public.plan SET precio_mensual=:new, updated_at=now() "
    "WHERE codigo=:code AND precio_mensual=:old"
)


def upgrade() -> None:
    for code, old, new in PRICES:
        op.execute(_SET_PRICE.bindparams(code=code, old=old, new=new))


def downgrade() -> None:
    for code, old, new in PRICES:
        op.execute(_SET_PRICE.bindparams(code=code, old=new, new=old))
