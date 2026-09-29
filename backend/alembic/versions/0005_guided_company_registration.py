"""Persistencia transaccional del onboarding guiado de empresa."""

from collections.abc import Sequence

from alembic import op

revision: str = "0005_guided_company_registration"
down_revision: str | None = "0004_company_onboarding_catalogs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.empresa ADD COLUMN agente_retencion boolean NOT NULL DEFAULT false"
    )
    op.execute(
        """
        CREATE TABLE public.empresa_representante_legal (
            representante_legal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            empresa_id uuid NOT NULL UNIQUE,
            nombre character varying(180) NOT NULL,
            cedula character varying(10) NOT NULL,
            created_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT ck_empresa_representante_nombre
                CHECK (length(trim(nombre)) BETWEEN 1 AND 180),
            CONSTRAINT ck_empresa_representante_cedula
                CHECK (cedula ~ '^[0-9]{10}$'),
            CONSTRAINT fk_empresa_representante_empresa_id
                FOREIGN KEY (empresa_id) REFERENCES public.empresa(empresa_id)
                ON UPDATE CASCADE ON DELETE CASCADE
        )
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_empresa_representante_updated_at
        BEFORE UPDATE ON public.empresa_representante_legal
        FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at()
        """
    )
    op.execute(
        """
        INSERT INTO public.cluster_industria (
            cluster_id,codigo,nombre,descripcion,activo
        )
        VALUES
            (
                '70000000-0000-4000-8000-000000000001', 'MANUFACTURA', 'Manufactura',
                'Actividades de manufactura.', true
            ),
            (
                '70000000-0000-4000-8000-000000000002', 'COMERCIO', 'Comercio',
                'Actividades de comercio.', true
            ),
            (
                '70000000-0000-4000-8000-000000000003', 'SERVICIOS', 'Servicios',
                'Actividades de servicios.', true
            ),
            (
                '70000000-0000-4000-8000-000000000004', 'CONSTRUCCION', 'Construccion',
                'Actividades de construccion.', true
            ),
            (
                '70000000-0000-4000-8000-000000000005', 'TRANSPORTE', 'Transporte',
                'Actividades de transporte.', true
            ),
            (
                '70000000-0000-4000-8000-000000000006', 'OTROS', 'Otros',
                'Actividades sin sector agrupado.', true
            )
        ON CONFLICT DO NOTHING
        """
    )
    op.execute(
        """
        UPDATE public.actividad_economica AS activity
        SET cluster_predeterminado_id = cluster.cluster_id
        FROM public.cluster_industria AS cluster
        WHERE activity.cluster_predeterminado_id IS NULL
          AND cluster.codigo = CASE lower(activity.sector)
              WHEN 'manufactura' THEN 'MANUFACTURA'
              WHEN 'comercio' THEN 'COMERCIO'
              WHEN 'servicios' THEN 'SERVICIOS'
              WHEN 'construccion' THEN 'CONSTRUCCION'
              WHEN 'construcción' THEN 'CONSTRUCCION'
              WHEN 'transporte' THEN 'TRANSPORTE'
              ELSE 'OTROS'
          END
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM public.empresa WHERE agente_retencion) THEN
                RAISE EXCEPTION 'No se puede retirar agente_retencion con empresas que lo usan';
            END IF;
        END
        $$
        """
    )
    # Solo se enlazaron actividades que antes no tenían cluster, así que se
    # puede revertir ese backfill sin alterar asociaciones previas.
    op.execute(
        "UPDATE public.actividad_economica SET cluster_predeterminado_id=NULL "
        "WHERE cluster_predeterminado_id::text LIKE '70000000-0000-4000-8000-%'"
    )
    op.execute(
        "DROP TRIGGER trg_empresa_representante_updated_at ON public.empresa_representante_legal"
    )
    op.execute("DROP TABLE public.empresa_representante_legal")
    op.execute("ALTER TABLE public.empresa DROP COLUMN agente_retencion")
    op.execute(
        "DELETE FROM public.cluster_industria WHERE cluster_id::text LIKE "
        "'70000000-0000-4000-8000-%'"
    )
