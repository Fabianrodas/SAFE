"""Secretos cifrados y replay protection para TOTP."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0003_totp_account_security"
down_revision: str | None = "0002_identity_catalog_seed"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("usuario", sa.Column("mfa_secret_enc", sa.LargeBinary(), nullable=True))
    op.add_column("usuario", sa.Column("mfa_last_used_step", sa.BigInteger(), nullable=True))


def downgrade() -> None:
    refuse_downgrade_if(
        "usuario",
        "mfa_secret_enc IS NOT NULL OR mfa_last_used_step IS NOT NULL",
    )
    op.drop_column("usuario", "mfa_last_used_step")
    op.drop_column("usuario", "mfa_secret_enc")
