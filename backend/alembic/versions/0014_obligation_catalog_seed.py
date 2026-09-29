"""Seed the current company obligation catalog without activating legal rules."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0014_obligation_catalog"
down_revision: str | None = "0013_financial_indicators"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CATALOG = (
    (
        "75400000-0000-4000-8000-000000000001",
        "IVA_MENSUAL",
        "Declaración de IVA",
        "Declaración periódica del Impuesto al Valor Agregado.",
        "TRIBUTARIA",
        "SRI",
        "MENSUAL",
        True,
        True,
    ),
    (
        "75400000-0000-4000-8000-000000000002",
        "RET_FUENTE_MENSUAL",
        "Retención en la fuente del Impuesto a la Renta",
        "Declaración periódica de retenciones en la fuente.",
        "TRIBUTARIA",
        "SRI",
        "MENSUAL",
        True,
        True,
    ),
    (
        "75400000-0000-4000-8000-000000000003",
        "IR_SOCIEDADES",
        "Impuesto a la Renta — Sociedades",
        "Declaración anual de impuesto a la renta para sociedades.",
        "TRIBUTARIA",
        "SRI",
        "ANUAL",
        True,
        True,
    ),
    (
        "75400000-0000-4000-8000-000000000004",
        "ANTICIPO_IR",
        "Anticipo del Impuesto a la Renta",
        "Obligación catalogada; su aplicabilidad depende de una regla vigente.",
        "TRIBUTARIA",
        "SRI",
        "SEMESTRAL",
        True,
        True,
    ),
    (
        "75400000-0000-4000-8000-000000000005",
        "CUOTA_RIMPE",
        "Cuota RIMPE Negocio Popular",
        "Obligación catalogada; su aplicabilidad depende de una regla vigente.",
        "TRIBUTARIA",
        "SRI",
        "SEMESTRAL",
        False,
        True,
    ),
)


def upgrade() -> None:
    # Formularios are intentionally not persisted while product decision D02 is open.
    # No applicability/date formula is activated until the tax-domain review is done.
    op.get_bind().execute(
        text(
            "INSERT INTO public.obligacion (obligacion_id,codigo,nombre,descripcion,categoria,"
            "institucion,periodicidad,usa_noveno_digito,permite_monto_estimado) VALUES "
            "(:id,:code,:name,:description,CAST(:category AS public.categoria_obligacion_enum),"
            ":institution,CAST(:periodicity AS public.periodicidad_obligacion_enum),"
            ":ninth,:estimate) "
            "ON CONFLICT (codigo) DO NOTHING"
        ),
        [
            {
                "id": row[0],
                "code": row[1],
                "name": row[2],
                "description": row[3],
                "category": row[4],
                "institution": row[5],
                "periodicity": row[6],
                "ninth": row[7],
                "estimate": row[8],
            }
            for row in CATALOG
        ],
    )


def downgrade() -> None:
    ids = [row[0] for row in CATALOG]
    has_references = op.get_bind().scalar(
        text(
            "SELECT EXISTS(SELECT 1 FROM public.obligacion_empresa WHERE obligacion_id=ANY(:ids)) "
            "OR EXISTS(SELECT 1 FROM public.regla_obligacion WHERE obligacion_id=ANY(:ids))"
        ),
        {"ids": ids},
    )
    if has_references:
        raise RuntimeError(
            "Cannot remove the seeded obligation catalog while rules or company obligations use it"
        )
    op.get_bind().execute(
        text("DELETE FROM public.obligacion WHERE obligacion_id=ANY(:ids)"),
        {"ids": ids},
    )
