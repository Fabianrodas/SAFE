"""Add declared sales metadata and RIMPE Emprendedor for societies."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0046_company_size_sales"
down_revision: str | None = "0045_indicator_snapshots"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("empresa", sa.Column("ventas_anuales", sa.Numeric(14, 2)), schema="public")
    op.add_column(
        "empresa", sa.Column("periodo_ventas_anuales", sa.SmallInteger()), schema="public"
    )
    op.add_column(
        "empresa", sa.Column("fuente_clasificacion_tamano", sa.String(40)), schema="public"
    )
    op.execute(
        "UPDATE public.empresa SET fuente_clasificacion_tamano='PERSONAL_REGISTRADO' "
        "WHERE fuente_clasificacion_tamano IS NULL"
    )
    op.alter_column(
        "empresa",
        "fuente_clasificacion_tamano",
        existing_type=sa.String(40),
        nullable=False,
        server_default="PERSONAL_REGISTRADO",
        schema="public",
    )
    op.create_check_constraint(
        "ck_empresa_ventas_anuales_no_negativas",
        "empresa",
        "ventas_anuales IS NULL OR ventas_anuales >= 0",
        schema="public",
    )
    op.create_check_constraint(
        "ck_empresa_ventas_periodo_juntos",
        "empresa",
        "(ventas_anuales IS NULL) = (periodo_ventas_anuales IS NULL)",
        schema="public",
    )
    op.create_check_constraint(
        "ck_empresa_fuente_clasificacion_tamano",
        "empresa",
        "fuente_clasificacion_tamano IN ('VENTAS_ANUALES_DECLARADAS', 'PERSONAL_REGISTRADO')",
        schema="public",
    )
    op.execute(
        """
        INSERT INTO public.tipo_contribuyente (
            tipo_contribuyente_id,codigo,nombre,descripcion,tipo_persona,regimen_tributario,
            obligado_contabilidad,contribuyente_especial,agente_retencion,
            gran_contribuyente,declara_iva,periodicidad_iva,declara_renta,
            emite_factura,activo
        ) VALUES (
            '60000000-0000-4000-8000-000000000005','RIMPE_EMPRENDEDOR_SOCIEDAD',
            'RIMPE Emprendedor - Sociedad',
            'Sociedad con RIMPE Emprendedor según la información declarada por la empresa.',
            'JURIDICA','RIMPE',true,false,false,false,true,'MENSUAL',true,true,true
        ) ON CONFLICT DO NOTHING
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$ BEGIN
            IF EXISTS (
                SELECT 1 FROM public.empresa AS company
                JOIN public.tipo_contribuyente AS taxpayer
                  ON taxpayer.tipo_contribuyente_id=company.tipo_contribuyente_id
                WHERE taxpayer.codigo='RIMPE_EMPRENDEDOR_SOCIEDAD'
            ) THEN
                RAISE EXCEPTION 'No se puede retirar RIMPE Emprendedor mientras lo usa una empresa';
            END IF;
        END $$
        """
    )
    op.execute("DELETE FROM public.tipo_contribuyente WHERE codigo='RIMPE_EMPRENDEDOR_SOCIEDAD'")
    bind = op.get_bind()
    for constraint in (
        "ck_empresa_fuente_clasificacion_tamano",
        "ck_empresa_ventas_periodo_juntos",
        "ck_empresa_ventas_anuales_no_negativas",
    ):
        # This revision's original create_check_constraint calls passed an
        # already-prefixed name through the metadata convention, which added
        # `ck_empresa_` again. Accept both forms so existing upgraded databases
        # can still downgrade safely.
        for existing_name in (constraint, f"ck_empresa_{constraint}"):
            exists = bind.scalar(
                sa.text(
                    "SELECT EXISTS (SELECT 1 FROM pg_constraint "
                    "WHERE conrelid='public.empresa'::regclass AND conname=:name)"
                ),
                {"name": existing_name},
            )
            if exists:
                op.drop_constraint(
                    op.f(existing_name),
                    "empresa",
                    type_="check",
                    schema="public",
                )
    op.drop_column("empresa", "fuente_clasificacion_tamano", schema="public")
    op.drop_column("empresa", "periodo_ventas_anuales", schema="public")
    op.drop_column("empresa", "ventas_anuales", schema="public")
