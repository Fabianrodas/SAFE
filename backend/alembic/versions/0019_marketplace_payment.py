"""Persist Marketplace payment splits and serialize payment attempts."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0019_marketplace_payment"
down_revision: str | None = "0018_market_res_holds"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.pago "
        "ADD COLUMN comision_porcentaje numeric(5,2), "
        "ADD COLUMN comision numeric(18,2), "
        "ADD COLUMN neto_profesional numeric(18,2)"
    )
    op.execute(
        "UPDATE public.pago SET comision_porcentaje=0.00,comision=0.00,neto_profesional=monto "
        "WHERE tipo_pago='CONTACTO_PROFESIONAL'"
    )
    op.execute(
        "ALTER TABLE public.pago "
        "ADD CONSTRAINT ck_pago_marketplace_snapshot CHECK ("
        "(tipo_pago='CONTACTO_PROFESIONAL' AND solicitud_contacto_id IS NOT NULL "
        "AND comision_porcentaje IS NOT NULL AND comision IS NOT NULL "
        "AND neto_profesional IS NOT NULL) OR "
        "(tipo_pago='SUSCRIPCION' AND comision_porcentaje IS NULL "
        "AND comision IS NULL AND neto_profesional IS NULL)), "
        "ADD CONSTRAINT ck_pago_marketplace_rate CHECK ("
        "comision_porcentaje IS NULL OR comision_porcentaje BETWEEN 0 AND 100), "
        "ADD CONSTRAINT ck_pago_marketplace_split CHECK ("
        "tipo_pago <> 'CONTACTO_PROFESIONAL' OR (comision >= 0 AND neto_profesional >= 0 "
        "AND comision <= monto AND monto = comision + neto_profesional))"
    )
    op.execute(
        "WITH ranked AS (SELECT pago_id,row_number() OVER (PARTITION BY solicitud_contacto_id "
        "ORDER BY fecha_intento DESC,pago_id DESC) AS position FROM public.pago "
        "WHERE tipo_pago='CONTACTO_PROFESIONAL' AND estado='PENDIENTE' "
        "AND solicitud_contacto_id IS NOT NULL) UPDATE public.pago payment "
        "SET estado='RECHAZADO',mensaje_proveedor='Cierre de intento pendiente previo' "
        "FROM ranked WHERE payment.pago_id=ranked.pago_id AND ranked.position>1"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_pago_idempotency_marketplace "
        "ON public.pago(solicitud_contacto_id,clave_idempotencia) "
        "WHERE tipo_pago='CONTACTO_PROFESIONAL' AND solicitud_contacto_id IS NOT NULL "
        "AND clave_idempotencia IS NOT NULL"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_pago_one_pending_marketplace "
        "ON public.pago(solicitud_contacto_id) "
        "WHERE tipo_pago='CONTACTO_PROFESIONAL' AND estado='PENDIENTE' "
        "AND solicitud_contacto_id IS NOT NULL"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "pago",
        "comision <> 0 OR comision_porcentaje <> 0",
    )
    op.execute("DROP INDEX public.uq_pago_one_pending_marketplace")
    op.execute("DROP INDEX public.uq_pago_idempotency_marketplace")
    op.execute(
        "ALTER TABLE public.pago DROP CONSTRAINT ck_pago_marketplace_split, "
        "DROP CONSTRAINT ck_pago_marketplace_rate, "
        "DROP CONSTRAINT ck_pago_marketplace_snapshot, "
        "DROP COLUMN neto_profesional, DROP COLUMN comision, DROP COLUMN comision_porcentaje"
    )
