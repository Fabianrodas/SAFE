"""Add PostgreSQL transactional outbox for durable background work."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0033_transactional_outbox"
down_revision: str | None = "0032_collab_response_window_idx"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE public.outbox_event ("
        "id uuid PRIMARY KEY,"
        "event_type varchar(120) NOT NULL,"
        "idempotency_key varchar(200) NOT NULL UNIQUE,"
        "payload jsonb NOT NULL,"
        "occurred_at timestamptz NOT NULL,"
        "available_at timestamptz NOT NULL,"
        "processed_at timestamptz,"
        "locked_at timestamptz,"
        "attempts integer NOT NULL DEFAULT 0,"
        "last_error_code varchar(80),"
        "status varchar(12) NOT NULL,"
        "CONSTRAINT ck_outbox_event_attempts_nonnegative CHECK (attempts >= 0),"
        "CONSTRAINT ck_outbox_event_status CHECK (status IN ('PENDING','PROCESSED','DEAD'))"
        ")"
    )
    op.execute(
        "CREATE INDEX idx_outbox_event_due "
        "ON public.outbox_event (available_at,occurred_at,id) "
        "WHERE status='PENDING'"
    )


def downgrade() -> None:
    refuse_downgrade_if("outbox_event")
    op.execute("DROP TABLE public.outbox_event")
