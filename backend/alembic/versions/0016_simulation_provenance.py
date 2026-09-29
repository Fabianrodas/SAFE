"""Persist immutable input and formula snapshots for each simulation result."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0016_simulation_provenance"
down_revision: str | None = "0015_durable_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.simulacion "
        "ADD COLUMN escenario_codigo_snapshot varchar(50), "
        "ADD COLUMN escenario_nombre_snapshot varchar(180), "
        "ADD COLUMN escenario_categoria_snapshot public.categoria_escenario_enum"
    )
    op.execute("ALTER TABLE public.simulacion DISABLE TRIGGER trg_simulacion_no_update")
    op.execute(
        "UPDATE public.simulacion run SET "
        "escenario_codigo_snapshot=scenario.codigo, escenario_nombre_snapshot=scenario.nombre, "
        "escenario_categoria_snapshot=scenario.categoria "
        "FROM public.escenario_simulacion scenario "
        "WHERE scenario.escenario_id=run.escenario_id"
    )
    op.execute("ALTER TABLE public.simulacion ENABLE TRIGGER trg_simulacion_no_update")
    op.execute(
        "ALTER TABLE public.entrada_simulacion "
        "ADD COLUMN variable_codigo_snapshot varchar(50), "
        "ADD COLUMN variable_nombre_snapshot varchar(180), "
        "ADD COLUMN variable_tipo_dato_snapshot public.tipo_variable_escenario_enum, "
        "ADD COLUMN unidad_snapshot varchar(30), "
        "ADD COLUMN valor_minimo_snapshot numeric(18,4), "
        "ADD COLUMN valor_maximo_snapshot numeric(18,4), "
        "ADD COLUMN obligatoria_snapshot boolean"
    )
    op.execute(
        "ALTER TABLE public.resultado_simulacion "
        "ADD COLUMN codigo_snapshot varchar(60), "
        "ADD COLUMN nombre_snapshot varchar(180), "
        "ADD COLUMN formula_snapshot text, "
        "ADD COLUMN formula_sha256 char(64), "
        "ADD COLUMN formula_validada_snapshot boolean, "
        "ADD COLUMN tipo_resultado_snapshot public.tipo_resultado_escenario_enum, "
        "ADD COLUMN unidad_snapshot varchar(30)"
    )

    op.execute(
        "ALTER TABLE public.entrada_simulacion DISABLE TRIGGER trg_entrada_simulacion_no_update"
    )
    op.execute(
        "UPDATE public.entrada_simulacion entry SET "
        "variable_codigo_snapshot=variable.codigo, "
        "variable_nombre_snapshot=variable.nombre, "
        "variable_tipo_dato_snapshot=variable.tipo_dato, "
        "unidad_snapshot=variable.unidad, "
        "valor_minimo_snapshot=variable.valor_minimo, "
        "valor_maximo_snapshot=variable.valor_maximo, "
        "obligatoria_snapshot=variable.obligatoria "
        "FROM public.variable_escenario variable "
        "WHERE variable.variable_escenario_id=entry.variable_escenario_id"
    )
    op.execute(
        "ALTER TABLE public.entrada_simulacion ENABLE TRIGGER trg_entrada_simulacion_no_update"
    )
    op.execute(
        "ALTER TABLE public.resultado_simulacion DISABLE TRIGGER trg_resultado_simulacion_no_update"
    )
    op.execute(
        "UPDATE public.resultado_simulacion result SET "
        "codigo_snapshot=definition.codigo, nombre_snapshot=definition.nombre, "
        "formula_snapshot=definition.formula, "
        "formula_sha256=encode(sha256(convert_to(definition.formula,'UTF8')),'hex'), "
        "formula_validada_snapshot=definition.formula_validada, "
        "tipo_resultado_snapshot=definition.tipo_resultado, unidad_snapshot=definition.unidad "
        "FROM public.resultado_escenario definition "
        "WHERE definition.resultado_escenario_id=result.resultado_escenario_id"
    )
    op.execute(
        "ALTER TABLE public.resultado_simulacion ENABLE TRIGGER trg_resultado_simulacion_no_update"
    )

    op.execute(
        "ALTER TABLE public.simulacion "
        "ALTER COLUMN escenario_codigo_snapshot SET NOT NULL, "
        "ALTER COLUMN escenario_nombre_snapshot SET NOT NULL, "
        "ALTER COLUMN escenario_categoria_snapshot SET NOT NULL"
    )
    op.execute(
        "ALTER TABLE public.entrada_simulacion "
        "ALTER COLUMN variable_codigo_snapshot SET NOT NULL, "
        "ALTER COLUMN variable_nombre_snapshot SET NOT NULL, "
        "ALTER COLUMN variable_tipo_dato_snapshot SET NOT NULL, "
        "ALTER COLUMN obligatoria_snapshot SET NOT NULL"
    )
    op.execute(
        "ALTER TABLE public.resultado_simulacion "
        "ALTER COLUMN codigo_snapshot SET NOT NULL, "
        "ALTER COLUMN nombre_snapshot SET NOT NULL, "
        "ALTER COLUMN formula_snapshot SET NOT NULL, "
        "ALTER COLUMN formula_sha256 SET NOT NULL, "
        "ALTER COLUMN formula_validada_snapshot SET NOT NULL, "
        "ALTER COLUMN tipo_resultado_snapshot SET NOT NULL"
    )
    op.execute(
        "CREATE INDEX idx_simulacion_created_by_month "
        "ON public.simulacion (created_by, created_at DESC) WHERE created_by IS NOT NULL"
    )


def downgrade() -> None:
    has_simulations = op.get_bind().scalar(text("SELECT EXISTS (SELECT 1 FROM public.simulacion)"))
    if has_simulations:
        raise RuntimeError("Cannot downgrade simulation provenance while simulation history exists")
    op.execute("DROP INDEX public.idx_simulacion_created_by_month")
    op.execute(
        "ALTER TABLE public.resultado_simulacion "
        "DROP COLUMN codigo_snapshot, DROP COLUMN nombre_snapshot, DROP COLUMN formula_snapshot, "
        "DROP COLUMN formula_sha256, DROP COLUMN formula_validada_snapshot, "
        "DROP COLUMN tipo_resultado_snapshot, DROP COLUMN unidad_snapshot"
    )
    op.execute(
        "ALTER TABLE public.entrada_simulacion "
        "DROP COLUMN variable_codigo_snapshot, DROP COLUMN variable_nombre_snapshot, "
        "DROP COLUMN variable_tipo_dato_snapshot, DROP COLUMN unidad_snapshot, "
        "DROP COLUMN valor_minimo_snapshot, DROP COLUMN valor_maximo_snapshot, "
        "DROP COLUMN obligatoria_snapshot"
    )
    op.execute(
        "ALTER TABLE public.simulacion "
        "DROP COLUMN escenario_codigo_snapshot, DROP COLUMN escenario_nombre_snapshot, "
        "DROP COLUMN escenario_categoria_snapshot"
    )
