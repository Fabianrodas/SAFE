"""Persist Marketplace response deadlines and cancellation history."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0042_marketplace_lifecycle"
down_revision: str | None = "0041_booking_snapshots"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "ADD COLUMN respuesta_expira_at timestamptz, "
        "ADD COLUMN motivo_cancelacion text, "
        "ADD COLUMN cancelada_por_usuario_id uuid REFERENCES public.usuario(usuario_id) "
        "ON DELETE SET NULL, "
        "ADD COLUMN cancelada_en timestamptz, "
        "ADD COLUMN caducada_en timestamptz"
    )
    # Existing requests get a full new response window instead of expiring on deploy.
    op.execute(
        "UPDATE public.solicitud_contacto SET respuesta_expira_at="
        "GREATEST(created_at+interval '48 hours',clock_timestamp()+interval '48 hours') "
        "WHERE estado='ENVIADA'"
    )
    op.execute("ALTER TABLE public.solicitud_contacto DROP CONSTRAINT ck_solicitud_contacto_estado")
    op.execute(
        "ALTER TABLE public.solicitud_contacto ADD CONSTRAINT ck_solicitud_contacto_estado "
        "CHECK (estado IN ('PENDIENTE_PAGO','PAGADA','ENVIADA','ACEPTADA','RECHAZADA',"
        "'CONTACTO_LIBERADO','FINALIZADA','CANCELADA','CADUCADA'))"
    )
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "ADD CONSTRAINT ck_solicitud_cancel_metadata CHECK ("
        "estado<>'CANCELADA' OR (cancelada_en IS NOT NULL "
        "AND motivo_cancelacion IS NOT NULL "
        "AND length(trim(motivo_cancelacion)) BETWEEN 10 AND 500)), "
        "ADD CONSTRAINT ck_solicitud_expiry_metadata CHECK ("
        "estado<>'CADUCADA' OR caducada_en IS NOT NULL)"
    )
    op.execute(
        "CREATE INDEX idx_solicitud_marketplace_expiration "
        "ON public.solicitud_contacto(hold_expira_at,respuesta_expira_at) "
        "WHERE estado IN ('PENDIENTE_PAGO','ENVIADA')"
    )
    op.execute(
        "ALTER TABLE public.cita "
        "ADD COLUMN cancelado_por_usuario_id uuid REFERENCES public.usuario(usuario_id) "
        "ON DELETE SET NULL, ADD COLUMN cancelada_en timestamptz"
    )
    op.execute(
        "CREATE TABLE public.cita_reprogramacion ("
        "reprogramacion_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "
        "cita_id uuid NOT NULL REFERENCES public.cita(cita_id) ON DELETE CASCADE, "
        "propuesto_por_usuario_id uuid NOT NULL REFERENCES public.usuario(usuario_id) "
        "ON DELETE RESTRICT, "
        "fecha_inicio timestamptz NOT NULL, fecha_fin timestamptz NOT NULL, "
        "zona_horaria varchar(128) NOT NULL, motivo varchar(500) NOT NULL, "
        "estado varchar(20) NOT NULL DEFAULT 'PENDIENTE', "
        "resuelto_por_usuario_id uuid REFERENCES public.usuario(usuario_id) ON DELETE SET NULL, "
        "resuelto_en timestamptz, "
        "created_at timestamptz NOT NULL DEFAULT clock_timestamp(), "
        "CONSTRAINT ck_cita_reprogramacion_fechas CHECK (fecha_fin>fecha_inicio), "
        "CONSTRAINT ck_cita_reprogramacion_zona CHECK (length(trim(zona_horaria))>0), "
        "CONSTRAINT ck_cita_reprogramacion_motivo CHECK (length(trim(motivo)) BETWEEN 10 AND 500), "
        "CONSTRAINT ck_cita_reprogramacion_estado CHECK (estado IN "
        "('PENDIENTE','ACEPTADA','RECHAZADA','RETIRADA')), "
        "CONSTRAINT ck_cita_reprogramacion_resolucion CHECK ("
        "(estado='PENDIENTE' AND resuelto_por_usuario_id IS NULL AND resuelto_en IS NULL) OR "
        "(estado<>'PENDIENTE' AND resuelto_por_usuario_id IS NOT NULL AND resuelto_en IS NOT NULL))"
        ")"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_cita_reprogramacion_pendiente "
        "ON public.cita_reprogramacion(cita_id) WHERE estado='PENDIENTE'"
    )
    op.execute(
        "CREATE INDEX idx_cita_reprogramacion_historial "
        "ON public.cita_reprogramacion(cita_id,created_at DESC)"
    )


def downgrade() -> None:
    refuse_downgrade_if("cita_reprogramacion")
    refuse_downgrade_if(
        "cita",
        "cancelada_en IS NOT NULL OR cancelado_por_usuario_id IS NOT NULL",
    )
    refuse_downgrade_if(
        "solicitud_contacto",
        "num_nonnulls(caducada_en, cancelada_en, cancelada_por_usuario_id, "
        "motivo_cancelacion, respuesta_expira_at) > 0",
    )
    op.execute("DROP INDEX public.idx_cita_reprogramacion_historial")
    op.execute("DROP INDEX public.uq_cita_reprogramacion_pendiente")
    op.execute("DROP TABLE public.cita_reprogramacion")
    op.execute("DROP INDEX public.idx_solicitud_marketplace_expiration")
    op.execute(
        "ALTER TABLE public.cita DROP COLUMN cancelada_en, DROP COLUMN cancelado_por_usuario_id"
    )
    # Restore the previous request vocabulary before its check constraint is applied.
    # The old schema has no distinct cancelled/expired states, so retain a useful
    # explanation in the rejection reason and keep the response timestamp.
    op.execute(
        "UPDATE public.solicitud_contacto SET estado='RECHAZADA',"
        "motivo_rechazo=CASE "
        "WHEN estado='CANCELADA' THEN COALESCE(NULLIF(trim(motivo_rechazo),''),"
        "NULLIF(trim(motivo_cancelacion),''),'La empresa canceló la solicitud.') "
        "ELSE COALESCE(NULLIF(trim(motivo_rechazo),''),"
        "'La solicitud venció sin recibir respuesta dentro del plazo.') END,"
        "fecha_respuesta=COALESCE(fecha_respuesta,cancelada_en,caducada_en,clock_timestamp()),"
        "updated_at=clock_timestamp() WHERE estado IN ('CANCELADA','CADUCADA')"
    )
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "DROP CONSTRAINT ck_solicitud_expiry_metadata, "
        "DROP CONSTRAINT ck_solicitud_cancel_metadata, "
        "DROP CONSTRAINT ck_solicitud_contacto_estado, "
        "ADD CONSTRAINT ck_solicitud_contacto_estado CHECK (estado IN ("
        "'PENDIENTE_PAGO','PAGADA','ENVIADA','ACEPTADA','RECHAZADA',"
        "'CONTACTO_LIBERADO','FINALIZADA')), "
        "DROP COLUMN caducada_en, DROP COLUMN cancelada_en, "
        "DROP COLUMN cancelada_por_usuario_id, DROP COLUMN motivo_cancelacion, "
        "DROP COLUMN respuesta_expira_at"
    )
