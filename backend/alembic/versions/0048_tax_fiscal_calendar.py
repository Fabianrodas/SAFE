"""Persist fiscal-cycle and holiday provenance for generated obligations."""

from collections.abc import Sequence
from uuid import UUID

import sqlalchemy as sa
from alembic import op

revision: str = "0048_tax_fiscal_calendar"
down_revision: str | None = "0047_tax_rule_review"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_RIMPE_NATURAL_ID = "75400000-0000-4000-8000-000000000006"


def upgrade() -> None:
    op.add_column(
        "obligacion_empresa", sa.Column("periodo_hasta", sa.Date(), nullable=True), schema="public"
    )
    op.add_column(
        "obligacion_empresa",
        sa.Column("periodicidad_aplicada", sa.String(20), nullable=True),
        schema="public",
    )
    op.add_column(
        "obligacion_empresa",
        sa.Column("fecha_calculada", sa.Date(), nullable=True),
        schema="public",
    )
    op.add_column(
        "obligacion_empresa",
        sa.Column("motivo_ajuste", sa.String(100), nullable=True),
        schema="public",
    )
    op.add_column(
        "obligacion_empresa",
        sa.Column("parametro_feriados_id", sa.UUID(), nullable=True),
        schema="public",
    )
    op.add_column(
        "obligacion_empresa",
        sa.Column(
            "estado_calculo",
            sa.String(30),
            nullable=False,
            server_default="LEGACY_SIN_VERSION",
        ),
        schema="public",
    )
    op.execute(
        "UPDATE public.obligacion_empresa instance SET "
        "periodicidad_aplicada=obligation.periodicidad::text, "
        "periodo_hasta=CASE obligation.periodicidad::text "
        "WHEN 'MENSUAL' THEN "
        "(date_trunc('month',instance.periodo)+interval '1 month - 1 day')::date "
        "WHEN 'SEMESTRAL' THEN make_date(EXTRACT(YEAR FROM instance.periodo)::integer, "
        "CASE WHEN EXTRACT(MONTH FROM instance.periodo)<=6 THEN 6 ELSE 12 END, "
        "CASE WHEN EXTRACT(MONTH FROM instance.periodo)<=6 THEN 30 ELSE 31 END) "
        "WHEN 'ANUAL' THEN make_date(EXTRACT(YEAR FROM instance.periodo)::integer,12,31) "
        "ELSE instance.periodo END "
        "FROM public.obligacion obligation WHERE obligation.obligacion_id=instance.obligacion_id"
    )
    op.alter_column("obligacion_empresa", "periodo_hasta", nullable=False, schema="public")
    op.alter_column("obligacion_empresa", "periodicidad_aplicada", nullable=False, schema="public")
    op.drop_constraint(
        "uq_obligacion_empresa",
        "obligacion_empresa",
        schema="public",
        type_="unique",
    )
    op.create_unique_constraint(
        "uq_obligacion_empresa_ciclo",
        "obligacion_empresa",
        ["empresa_id", "obligacion_id", "periodo", "periodicidad_aplicada"],
        schema="public",
    )
    op.create_foreign_key(
        op.f("fk_obligacion_empresa_parametro_feriados_id"),
        "obligacion_empresa",
        "parametro_normativo",
        ["parametro_feriados_id"],
        ["parametro_normativo_id"],
        source_schema="public",
        referent_schema="public",
        onupdate="CASCADE",
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        op.f("ck_obligacion_empresa_periodo_orden"),
        "obligacion_empresa",
        "periodo_hasta >= periodo",
        schema="public",
    )
    op.create_check_constraint(
        op.f("ck_obligacion_empresa_periodicidad_aplicada"),
        "obligacion_empresa",
        "periodicidad_aplicada IN "
        "('MENSUAL','BIMESTRAL','TRIMESTRAL','SEMESTRAL','ANUAL','EVENTUAL')",
        schema="public",
    )
    op.create_check_constraint(
        op.f("ck_obligacion_empresa_estado_calculo"),
        "obligacion_empresa",
        "estado_calculo IN ('CALCULADA','LEGACY_SIN_VERSION')",
        schema="public",
    )
    op.create_check_constraint(
        op.f("ck_obligacion_empresa_calculo_trazable"),
        "obligacion_empresa",
        "estado_calculo <> 'CALCULADA' OR "
        "(fecha_calculada IS NOT NULL AND parametro_feriados_id IS NOT NULL)",
        schema="public",
    )
    op.create_index(
        "ix_obligacion_empresa_periodo_hasta",
        "obligacion_empresa",
        ["empresa_id", "periodo_hasta", "periodicidad_aplicada"],
        schema="public",
    )

    # The profile catalog contradicted SRI's published IVA cycle for RIMPE.
    op.execute(
        "UPDATE public.tipo_contribuyente SET periodicidad_iva='SEMESTRAL' "
        "WHERE codigo IN ('RIMPE_EMPRENDEDOR','RIMPE_EMPRENDEDOR_SOCIEDAD')"
    )
    op.execute(
        "UPDATE public.tipo_contribuyente SET periodicidad_iva='NO_APLICA' "
        "WHERE codigo='RIMPE_NEGOCIO_POPULAR'"
    )
    # The old "quota" label implies a separate semiannual amount; the catalog
    # entry is in fact the annual RIMPE Negocio Popular income-tax declaration.
    op.execute(
        "UPDATE public.obligacion SET nombre='Impuesto a la Renta — Negocio Popular',"
        "descripcion='Declaración y pago anual del Impuesto a la Renta para Negocio Popular. "
        "Solo se genera con una regla publicada y vigente.',periodicidad='ANUAL',"
        "usa_noveno_digito=true WHERE codigo='CUOTA_RIMPE'"
    )
    # No generally applicable published advance-payment schedule is configured.
    op.execute(
        "UPDATE public.obligacion SET periodicidad='EVENTUAL',"
        "descripcion='Obligación catalogada sin calendario general publicado en SAFE. "
        "No se genera hasta contar con una regla vigente para el perfil.' "
        "WHERE codigo='ANTICIPO_IR'"
    )
    op.execute(
        sa.text(
            "INSERT INTO public.obligacion (obligacion_id,codigo,nombre,descripcion,categoria,"
            "institucion,periodicidad,usa_noveno_digito,permite_monto_estimado) VALUES "
            "(:id,'IR_RIMPE_EMPRENDEDOR','Impuesto a la Renta — RIMPE Emprendedor',"
            "'Declaración anual para persona natural RIMPE Emprendedor. "
            "Solo se genera con una regla publicada y vigente.',"
            "'TRIBUTARIA','SRI','ANUAL',true,true) "
            "ON CONFLICT (codigo) DO NOTHING"
        ).bindparams(
            sa.bindparam(
                "id",
                value=UUID(_RIMPE_NATURAL_ID),
                type_=sa.Uuid(),
                literal_execute=True,
            )
        )
    )


def downgrade() -> None:
    bind = op.get_bind()
    has_calculated_rows = bind.scalar(
        sa.text(
            "SELECT EXISTS(SELECT 1 FROM public.obligacion_empresa WHERE "
            "estado_calculo='CALCULADA' OR fecha_calculada IS NOT NULL "
            "OR parametro_feriados_id IS NOT NULL)"
        )
    )
    has_new_catalog_references = bind.scalar(
        sa.text(
            "SELECT EXISTS(SELECT 1 FROM public.obligacion_empresa instance "
            "JOIN public.obligacion obligation USING (obligacion_id) "
            "WHERE obligation.codigo='IR_RIMPE_EMPRENDEDOR') "
            "OR EXISTS(SELECT 1 FROM public.regla_obligacion rule "
            "JOIN public.obligacion obligation USING (obligacion_id) "
            "WHERE obligation.codigo='IR_RIMPE_EMPRENDEDOR')"
        )
    )
    if has_calculated_rows or has_new_catalog_references:
        raise RuntimeError("Cannot remove fiscal-calendar data after generated rules use it")

    bind.execute(
        sa.text("DELETE FROM public.obligacion WHERE obligacion_id=:id"),
        {"id": _RIMPE_NATURAL_ID},
    )
    op.drop_constraint(
        "uq_obligacion_empresa_ciclo",
        "obligacion_empresa",
        schema="public",
        type_="unique",
    )
    op.create_unique_constraint(
        "uq_obligacion_empresa",
        "obligacion_empresa",
        ["empresa_id", "obligacion_id", "periodo"],
        schema="public",
    )
    op.execute(
        "UPDATE public.obligacion SET nombre='Cuota RIMPE Negocio Popular',"
        "descripcion='Obligación catalogada; su aplicabilidad depende de una regla vigente.',"
        "periodicidad='SEMESTRAL',usa_noveno_digito=false WHERE codigo='CUOTA_RIMPE'"
    )
    op.execute(
        "UPDATE public.obligacion SET periodicidad='SEMESTRAL',"
        "descripcion='Obligación catalogada; su aplicabilidad depende de una regla vigente.' "
        "WHERE codigo='ANTICIPO_IR'"
    )
    op.execute(
        "UPDATE public.tipo_contribuyente SET periodicidad_iva='MENSUAL' "
        "WHERE codigo IN ('RIMPE_EMPRENDEDOR','RIMPE_EMPRENDEDOR_SOCIEDAD',"
        "'RIMPE_NEGOCIO_POPULAR')"
    )
    op.drop_index(
        "ix_obligacion_empresa_periodo_hasta", table_name="obligacion_empresa", schema="public"
    )
    for constraint in (
        op.f("ck_obligacion_empresa_calculo_trazable"),
        op.f("ck_obligacion_empresa_estado_calculo"),
        op.f("ck_obligacion_empresa_periodicidad_aplicada"),
        op.f("ck_obligacion_empresa_periodo_orden"),
    ):
        op.drop_constraint(constraint, "obligacion_empresa", schema="public")
    op.drop_constraint(
        op.f("fk_obligacion_empresa_parametro_feriados_id"),
        "obligacion_empresa",
        schema="public",
        type_="foreignkey",
    )
    for column in (
        "estado_calculo",
        "parametro_feriados_id",
        "motivo_ajuste",
        "fecha_calculada",
        "periodicidad_aplicada",
        "periodo_hasta",
    ):
        op.drop_column("obligacion_empresa", column, schema="public")
