"""Add reviewable account deletion requests (PROD-13 / D11).

A request never deletes data: it records the owner's intent so an Admin can
review it. At most one request per account can be pending.
"""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0034_account_deletion_requests"
down_revision: str | None = "0033_transactional_outbox"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE public.solicitud_eliminacion_cuenta ("
        "solicitud_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"
        "usuario_id uuid NOT NULL REFERENCES public.usuario(usuario_id) ON DELETE RESTRICT,"
        "estado varchar(12) NOT NULL DEFAULT 'PENDIENTE',"
        "motivo varchar(500),"
        "creado_en timestamptz NOT NULL DEFAULT now(),"
        "resuelto_en timestamptz,"
        "resuelto_por uuid REFERENCES public.usuario(usuario_id) ON DELETE RESTRICT,"
        "nota_resolucion varchar(500),"
        "CONSTRAINT ck_solicitud_eliminacion_estado CHECK "
        "(estado IN ('PENDIENTE','CANCELADA','ATENDIDA','RECHAZADA')),"
        "CONSTRAINT ck_solicitud_eliminacion_resolucion CHECK ("
        "(estado='PENDIENTE' AND resuelto_en IS NULL AND resuelto_por IS NULL "
        "AND nota_resolucion IS NULL) OR "
        "(estado='CANCELADA' AND resuelto_en IS NOT NULL AND resuelto_por IS NULL "
        "AND nota_resolucion IS NULL) OR "
        "(estado IN ('ATENDIDA','RECHAZADA') AND resuelto_en IS NOT NULL "
        "AND resuelto_por IS NOT NULL AND length(btrim(nota_resolucion)) > 0)"
        ")"
        ")"
    )
    op.execute(
        "CREATE UNIQUE INDEX uq_solicitud_eliminacion_pendiente "
        "ON public.solicitud_eliminacion_cuenta (usuario_id) WHERE estado='PENDIENTE'"
    )
    op.execute(
        "CREATE INDEX idx_solicitud_eliminacion_estado "
        "ON public.solicitud_eliminacion_cuenta (estado, creado_en DESC, solicitud_id)"
    )
    op.execute(
        "CREATE INDEX idx_solicitud_eliminacion_usuario "
        "ON public.solicitud_eliminacion_cuenta (usuario_id, creado_en DESC)"
    )


def downgrade() -> None:
    refuse_downgrade_if("solicitud_eliminacion_cuenta")
    op.execute("DROP TABLE public.solicitud_eliminacion_cuenta")
