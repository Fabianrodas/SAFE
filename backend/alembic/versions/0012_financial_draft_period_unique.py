"""Guarantee a single editable financial draft per company and period."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0012_financial_draft_idx"
down_revision: str | None = "0011_financial_input_concepts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    connection = op.get_bind()
    duplicates = connection.scalar(
        text(
            "SELECT EXISTS (SELECT 1 FROM public.registro_financiero "
            "WHERE estado='BORRADOR' GROUP BY empresa_id,periodo HAVING count(*)>1)"
        )
    )
    if duplicates:
        raise RuntimeError(
            "Cannot enforce one financial draft per company and period while duplicates exist"
        )
    op.create_index(
        "uq_registro_financiero_un_borrador_periodo",
        "registro_financiero",
        ["empresa_id", "periodo"],
        unique=True,
        schema="public",
        postgresql_where=text("estado = 'BORRADOR'"),
    )


def downgrade() -> None:
    op.drop_index(
        "uq_registro_financiero_un_borrador_periodo",
        table_name="registro_financiero",
        schema="public",
    )
