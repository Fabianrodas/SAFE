"""Versioned approval switch for the financial health score methodology."""

from collections.abc import Sequence

from alembic import op

revision: str = "0037_health_methodology"
down_revision: str | None = "0036_company_main_indicators"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE public.metodologia_salud ("
        "metodologia_salud_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"
        "version integer NOT NULL UNIQUE CHECK (version > 0),"
        "validada boolean NOT NULL,"
        "puntos_amarillo numeric(5,2) NOT NULL CHECK (puntos_amarillo BETWEEN 0 AND 100),"
        "aprobado_por uuid REFERENCES public.usuario(usuario_id) ON DELETE SET NULL,"
        "aprobado_en timestamptz,"
        "created_by uuid REFERENCES public.usuario(usuario_id) ON DELETE SET NULL,"
        "created_at timestamptz NOT NULL DEFAULT now(),"
        "CONSTRAINT ck_metodologia_salud_aprobacion "
        "CHECK (NOT validada OR aprobado_en IS NOT NULL)"
        ")"
    )
    # Version 1: switch off. A professional sets weights and turns it on from the admin.
    op.execute(
        "INSERT INTO public.metodologia_salud (version,validada,puntos_amarillo) "
        "VALUES (1,false,55)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE public.metodologia_salud")
