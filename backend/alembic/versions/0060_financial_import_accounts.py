"""Remember which SAFE concept each company gives to its own accounts."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0060_financial_import_accounts"
down_revision: str | None = "0059_hiring_monthly_detail"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cuenta_importacion_empresa",
        sa.Column("empresa_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("clave", sa.String(240), nullable=False),
        sa.Column("nombre", sa.String(300), nullable=False),
        sa.Column("concepto", sa.String(40), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["empresa_id"], ["public.empresa.empresa_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("empresa_id", "clave", name="pk_cuenta_importacion_empresa"),
        schema="public",
    )


def downgrade() -> None:
    # Only convenience choices are lost; no amounts are stored here.
    op.drop_table("cuenta_importacion_empresa", schema="public")
