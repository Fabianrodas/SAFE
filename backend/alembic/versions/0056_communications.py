"""Admin communications: draft, publish to companies and/or professionals, archive."""

from collections.abc import Sequence

from alembic import op

revision: str = "0056_communications"
down_revision: str | None = "0055_appointment_reminders"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE public.comunicado (
            comunicado_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            titulo varchar(180) NOT NULL CHECK (length(trim(titulo)) > 0),
            mensaje text NOT NULL CHECK (length(trim(mensaje)) BETWEEN 1 AND 2000),
            tipo varchar(30) NOT NULL
                CONSTRAINT ck_comunicado_tipo
                CHECK (tipo IN ('AVISO','CAMBIO_NORMATIVO','NOTICIA')),
            audiencia varchar(20) NOT NULL
                CONSTRAINT ck_comunicado_audiencia
                CHECK (audiencia IN ('EMPRESAS','PROFESIONALES','TODOS')),
            estado varchar(20) NOT NULL DEFAULT 'BORRADOR'
                CONSTRAINT ck_comunicado_estado
                CHECK (estado IN ('BORRADOR','PUBLICADA','ARCHIVADA')),
            destinatarios integer,
            created_by uuid REFERENCES public.usuario(usuario_id) ON DELETE SET NULL,
            updated_by uuid REFERENCES public.usuario(usuario_id) ON DELETE SET NULL,
            published_at timestamptz,
            archived_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ck_comunicado_publicacion CHECK (
                (estado = 'BORRADOR' AND published_at IS NULL)
                OR (estado <> 'BORRADOR' AND published_at IS NOT NULL)
            )
        )
        """
    )
    op.execute("CREATE INDEX idx_comunicado_updated ON public.comunicado (updated_at DESC)")


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM public.comunicado WHERE estado <> 'BORRADOR') THEN
                RAISE EXCEPTION 'No se pueden eliminar comunicaciones ya publicadas.';
            END IF;
        END $$
        """
    )
    op.execute("DROP TABLE public.comunicado")
