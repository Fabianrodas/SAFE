"""Persist each company's four main indicators (antes solo en el navegador)."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0036_company_main_indicators"
down_revision: str | None = "0035_initial_sim_scenarios"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE public.indicador_principal_empresa ("
        "empresa_id uuid NOT NULL REFERENCES public.empresa(empresa_id) ON DELETE CASCADE,"
        "posicion smallint NOT NULL,"
        "indicador_codigo varchar(40) NOT NULL "
        "REFERENCES public.indicador(codigo) ON UPDATE CASCADE,"
        "updated_at timestamptz NOT NULL DEFAULT now(),"
        "PRIMARY KEY (empresa_id, posicion),"
        "CONSTRAINT uq_indicador_principal_empresa_codigo UNIQUE (empresa_id, indicador_codigo),"
        "CONSTRAINT ck_indicador_principal_posicion CHECK (posicion BETWEEN 1 AND 4)"
        ")"
    )


def downgrade() -> None:
    refuse_downgrade_if("indicador_principal_empresa")
    op.execute("DROP TABLE public.indicador_principal_empresa")
