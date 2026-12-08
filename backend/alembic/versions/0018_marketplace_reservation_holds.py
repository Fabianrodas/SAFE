"""Persist server-priced, idempotent Marketplace reservation holds."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0018_market_res_holds"
down_revision: str | None = "0017_marketplace_specialties"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "ADD COLUMN fecha_slot_inicio timestamptz, "
        "ADD COLUMN fecha_slot_fin timestamptz, "
        "ADD COLUMN monto_cotizado numeric(18,2), "
        "ADD COLUMN hold_expira_at timestamptz, "
        "ADD COLUMN clave_idempotencia varchar(128), "
        "ADD COLUMN hash_solicitud varchar(64)"
    )
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "ADD CONSTRAINT ck_solicitud_slot_bounds CHECK ("
        "(fecha_slot_inicio IS NULL AND fecha_slot_fin IS NULL) OR "
        "(fecha_slot_inicio IS NOT NULL AND fecha_slot_fin IS NOT NULL "
        "AND fecha_slot_fin > fecha_slot_inicio)), "
        "ADD CONSTRAINT ck_solicitud_quote_nonnegative CHECK ("
        "monto_cotizado IS NULL OR monto_cotizado >= 0), "
        "ADD CONSTRAINT ck_solicitud_hold_after_creation CHECK ("
        "hold_expira_at IS NULL OR hold_expira_at > created_at), "
        "ADD CONSTRAINT ck_solicitud_idempotency_pair CHECK ("
        "(clave_idempotencia IS NULL AND hash_solicitud IS NULL) OR "
        "(clave_idempotencia IS NOT NULL AND hash_solicitud IS NOT NULL "
        "AND length(hash_solicitud)=64))"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_solicitud_empresa_idempotency "
        "ON public.solicitud_contacto (empresa_id,clave_idempotencia) "
        "WHERE clave_idempotencia IS NOT NULL"
    )
    op.execute(
        "CREATE INDEX idx_solicitud_active_marketplace_holds "
        "ON public.solicitud_contacto "
        "(colaborador_id,fecha_slot_inicio,fecha_slot_fin,hold_expira_at) "
        "WHERE estado='PENDIENTE_PAGO' AND fecha_slot_inicio IS NOT NULL"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "solicitud_contacto",
        "num_nonnulls(fecha_slot_inicio, fecha_slot_fin, monto_cotizado, hold_expira_at, "
        "clave_idempotencia, hash_solicitud) > 0",
    )
    op.execute("DROP INDEX public.idx_solicitud_active_marketplace_holds")
    op.execute("DROP INDEX public.uq_solicitud_empresa_idempotency")
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "DROP CONSTRAINT ck_solicitud_idempotency_pair, "
        "DROP CONSTRAINT ck_solicitud_hold_after_creation, "
        "DROP CONSTRAINT ck_solicitud_quote_nonnegative, "
        "DROP CONSTRAINT ck_solicitud_slot_bounds, "
        "DROP COLUMN hash_solicitud, "
        "DROP COLUMN clave_idempotencia, "
        "DROP COLUMN hold_expira_at, "
        "DROP COLUMN monto_cotizado, "
        "DROP COLUMN fecha_slot_fin, "
        "DROP COLUMN fecha_slot_inicio"
    )
