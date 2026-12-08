"""Persist idempotent subscription checkout and mock webhook events."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0010_payment_checkout"
down_revision: str | None = "0009_metodo_default_unique"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.pago "
        "ADD COLUMN plan_id uuid, "
        "ADD COLUMN metodo_pago_id uuid, "
        "ADD COLUMN clave_idempotencia varchar(120), "
        "ADD COLUMN solicitud_hash char(64)"
    )
    op.execute(
        "ALTER TABLE public.pago ADD CONSTRAINT fk_pago_plan_id "
        "FOREIGN KEY (plan_id) REFERENCES public.plan(plan_id) ON DELETE RESTRICT"
    )
    op.execute(
        "ALTER TABLE public.pago ADD CONSTRAINT fk_pago_metodo_pago_id "
        "FOREIGN KEY (metodo_pago_id) REFERENCES public.metodo_pago(metodo_pago_id) "
        "ON DELETE SET NULL"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_pago_idempotency_subscription "
        "ON public.pago(suscripcion_id, clave_idempotencia) "
        "WHERE clave_idempotencia IS NOT NULL"
    )
    op.execute(
        "WITH ranked AS (SELECT pago_id, row_number() OVER (PARTITION BY suscripcion_id "
        "ORDER BY fecha_intento DESC, pago_id DESC) AS position FROM public.pago "
        "WHERE tipo_pago='SUSCRIPCION' AND estado='PENDIENTE' AND suscripcion_id IS NOT NULL) "
        "UPDATE public.pago p SET estado='RECHAZADO', "
        "mensaje_proveedor='Cierre de intento duplicado previo' "
        "FROM ranked WHERE p.pago_id=ranked.pago_id AND ranked.position>1"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_pago_one_pending_subscription "
        "ON public.pago(suscripcion_id) WHERE tipo_pago='SUSCRIPCION' AND estado='PENDIENTE'"
    )
    op.execute(
        "CREATE TABLE public.evento_pago_mock ("
        "evento_pago_mock_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "
        "pago_id uuid NOT NULL REFERENCES public.pago(pago_id) ON DELETE CASCADE, "
        "proveedor_evento_id varchar(120) NOT NULL UNIQUE, "
        "payload_hash char(64) NOT NULL, "
        "tipo_evento varchar(40) NOT NULL CHECK (tipo_evento IN "
        "('payment.succeeded','payment.failed')), "
        "created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP"
        ")"
    )
    op.execute(
        "CREATE INDEX idx_evento_pago_mock_pago "
        "ON public.evento_pago_mock(pago_id, created_at DESC)"
    )


def downgrade() -> None:
    refuse_downgrade_if("evento_pago_mock")
    refuse_downgrade_if(
        "pago",
        "num_nonnulls(solicitud_hash, clave_idempotencia, metodo_pago_id, plan_id) > 0",
    )
    op.execute("DROP TABLE public.evento_pago_mock")
    op.execute("DROP INDEX public.uq_pago_one_pending_subscription")
    op.execute("DROP INDEX public.uq_pago_idempotency_subscription")
    op.execute("ALTER TABLE public.pago DROP CONSTRAINT fk_pago_metodo_pago_id")
    op.execute("ALTER TABLE public.pago DROP CONSTRAINT fk_pago_plan_id")
    op.execute(
        "ALTER TABLE public.pago DROP COLUMN solicitud_hash, "
        "DROP COLUMN clave_idempotencia, DROP COLUMN metodo_pago_id, DROP COLUMN plan_id"
    )
