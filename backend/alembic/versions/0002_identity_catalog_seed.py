"""Roles de aplicación y referencias públicas a las políticas vigentes."""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_identity_catalog_seed"
down_revision: str | None = "0001_safe_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO public.rol (codigo, nombre, descripcion, activo)
        VALUES
            ('ADMIN', 'Administrador', 'Administración de la plataforma.', true),
            ('EMPRESA', 'Usuario Empresa', 'Cuenta de una empresa usuaria.', true),
            ('COLABORADOR', 'Colaborador', 'Profesional colaborador de SAFE.', true)
        ON CONFLICT (codigo) DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO public.documento_legal (
            documento_legal_id, tipo, titulo, version, url_documento,
            fecha_publicacion, vigente_desde, estado
        )
        VALUES
            (
                '00000000-0000-4000-8000-000000000001', 'TERMINOS',
                'Términos y Condiciones', '1.0', '/terminos',
                DATE '2026-08-05', DATE '2026-08-05', 'PUBLICADO'
            ),
            (
                '00000000-0000-4000-8000-000000000002', 'PRIVACIDAD',
                'Política de Privacidad', '1.0', '/privacidad',
                DATE '2026-08-05', DATE '2026-08-05', 'PUBLICADO'
            )
        ON CONFLICT (tipo, version) DO NOTHING
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM public.aceptacion_legal
                WHERE documento_legal_id IN (
                    '00000000-0000-4000-8000-000000000001',
                    '00000000-0000-4000-8000-000000000002'
                )
            ) THEN
                RAISE EXCEPTION 'No se pueden retirar documentos legales aceptados por usuarios';
            END IF;
        END
        $$
        """
    )
    op.execute(
        """
        DELETE FROM public.documento_legal
        WHERE documento_legal_id IN (
            '00000000-0000-4000-8000-000000000001',
            '00000000-0000-4000-8000-000000000002'
        )
        """
    )
    op.execute(
        """
        DELETE FROM public.rol r
        WHERE r.codigo IN ('ADMIN', 'EMPRESA', 'COLABORADOR')
          AND NOT EXISTS (SELECT 1 FROM public.usuario u WHERE u.rol_id = r.rol_id)
        """
    )
