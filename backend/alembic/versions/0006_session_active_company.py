"""Active company belongs to an opaque server session."""

from collections.abc import Sequence

from alembic import op

revision: str = "0006_session_active_company"
down_revision: str | None = "0005_guided_company_registration"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.sesion_usuario ADD COLUMN empresa_activa_id uuid NULL "
        "REFERENCES public.empresa(empresa_id) ON DELETE SET NULL"
    )
    op.execute(
        "CREATE INDEX ix_sesion_usuario_empresa_activa ON public.sesion_usuario(empresa_activa_id) "
        "WHERE empresa_activa_id IS NOT NULL"
    )
    op.execute(
        """
        UPDATE public.sesion_usuario AS session
        SET empresa_activa_id = (
            SELECT empresa.empresa_id FROM public.empresa
            WHERE empresa.usuario_id=session.usuario_id AND empresa.estado='ACTIVA'
            ORDER BY empresa.created_at, empresa.empresa_id LIMIT 1
        )
        WHERE EXISTS (
            SELECT 1 FROM public.empresa
            WHERE empresa.usuario_id=session.usuario_id AND empresa.estado='ACTIVA'
        )
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM public.sesion_usuario WHERE empresa_activa_id IS NOT NULL) THEN
                RAISE EXCEPTION 'No se puede retirar el contexto activo mientras haya sesiones';
            END IF;
        END
        $$
        """
    )
    op.execute("DROP INDEX public.ix_sesion_usuario_empresa_activa")
    op.execute("ALTER TABLE public.sesion_usuario DROP COLUMN empresa_activa_id")
