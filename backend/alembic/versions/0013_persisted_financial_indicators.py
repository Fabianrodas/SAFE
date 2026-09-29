"""Seed the validated MVP indicator catalog and snapshot financial results."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import Boolean, Column, Numeric, Text, text
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0013_financial_indicators"
down_revision: str | None = "0012_financial_draft_idx"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


MAGNITUDES = (
    (
        "75300000-0000-4000-8000-000000000001",
        "ACTIVO_CORRIENTE",
        "Activo corriente",
        "EFECTIVO + CUENTAS_COBRAR + INVENTARIOS + OTROS_ACTIVOS_CORRIENTES",
    ),
    (
        "75300000-0000-4000-8000-000000000002",
        "ACTIVO_NO_CORRIENTE",
        "Activo no corriente",
        "ACTIVO_FIJO_NETO + OTROS_ACTIVOS_NO_CORRIENTES",
    ),
    (
        "75300000-0000-4000-8000-000000000003",
        "ACTIVO_TOTAL",
        "Activo total",
        "ACTIVO_CORRIENTE + ACTIVO_NO_CORRIENTE",
    ),
    (
        "75300000-0000-4000-8000-000000000004",
        "PASIVO_CORRIENTE",
        "Pasivo corriente",
        "CUENTAS_PAGAR + DEUDA_CORTO_PLAZO + OTROS_PASIVOS_CORRIENTES",
    ),
    (
        "75300000-0000-4000-8000-000000000005",
        "PASIVO_NO_CORRIENTE",
        "Pasivo no corriente",
        "DEUDA_LARGO_PLAZO + OTROS_PASIVOS_NO_CORRIENTES",
    ),
    (
        "75300000-0000-4000-8000-000000000006",
        "PASIVO_TOTAL",
        "Pasivo total",
        "PASIVO_CORRIENTE + PASIVO_NO_CORRIENTE",
    ),
    (
        "75300000-0000-4000-8000-000000000007",
        "PATRIMONIO",
        "Patrimonio",
        "CAPITAL_SOCIAL + RESULTADOS_ACUMULADOS",
    ),
    (
        "75300000-0000-4000-8000-000000000008",
        "UTILIDAD_BRUTA",
        "Utilidad bruta",
        "INGRESOS_OPERACIONALES - COSTO_VENTAS",
    ),
    (
        "75300000-0000-4000-8000-000000000009",
        "UTILIDAD_OPERACIONAL",
        "Utilidad operacional",
        "UTILIDAD_BRUTA - GASTOS_ADMINISTRACION - GASTOS_VENTAS - OTROS_GASTOS_OPERACIONALES",
    ),
    (
        "75300000-0000-4000-8000-000000000010",
        "UAII",
        "Utilidad antes de intereses e impuestos",
        "UTILIDAD_OPERACIONAL",
    ),
    (
        "75300000-0000-4000-8000-000000000011",
        "UAI",
        "Utilidad antes de impuestos",
        "UAII + OTROS_INGRESOS - GASTOS_FINANCIEROS",
    ),
    (
        "75300000-0000-4000-8000-000000000012",
        "UTILIDAD_NETA",
        "Utilidad neta",
        "UAI - IMPUESTO_RENTA",
    ),
)

# Thresholds and directions are the values previously used by the portal. They
# remain compatibility defaults until the admin catalog gains editable fields.
INDICATORS = (
    (
        "75200000-0000-4000-8000-000000000001",
        "LIQ_01",
        "LIQUIDEZ",
        "Liquidez corriente",
        "ACTIVO_CORRIENTE / PASIVO_CORRIENTE",
        "RATIO",
        1.5,
        1.0,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000002",
        "LIQ_02",
        "LIQUIDEZ",
        "Prueba ácida",
        "(ACTIVO_CORRIENTE - INVENTARIOS) / PASIVO_CORRIENTE",
        "RATIO",
        1.0,
        0.7,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000003",
        "SOL_01",
        "SOLVENCIA",
        "Endeudamiento del activo",
        "PASIVO_TOTAL / ACTIVO_TOTAL",
        "PORCENTAJE",
        0.4,
        0.6,
        False,
    ),
    (
        "75200000-0000-4000-8000-000000000004",
        "SOL_02",
        "SOLVENCIA",
        "Endeudamiento patrimonial",
        "PASIVO_TOTAL / PATRIMONIO",
        "RATIO",
        1.0,
        2.0,
        False,
    ),
    (
        "75200000-0000-4000-8000-000000000005",
        "SOL_03",
        "SOLVENCIA",
        "Endeudamiento del activo fijo",
        "PATRIMONIO / ACTIVO_FIJO_NETO",
        "RATIO",
        1.0,
        0.75,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000006",
        "SOL_04",
        "SOLVENCIA",
        "Endeudamiento a corto plazo",
        "PASIVO_CORRIENTE / PASIVO_TOTAL",
        "PORCENTAJE",
        0.5,
        0.7,
        False,
    ),
    (
        "75200000-0000-4000-8000-000000000007",
        "SOL_05",
        "SOLVENCIA",
        "Endeudamiento a largo plazo",
        "PASIVO_NO_CORRIENTE / PASIVO_TOTAL",
        "PORCENTAJE",
        0.5,
        0.3,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000008",
        "SOL_06",
        "SOLVENCIA",
        "Cobertura de intereses",
        "UTILIDAD_OPERACIONAL / GASTOS_FINANCIEROS",
        "RATIO",
        3.0,
        1.5,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000009",
        "SOL_07",
        "SOLVENCIA",
        "Apalancamiento",
        "ACTIVO_TOTAL / PATRIMONIO",
        "RATIO",
        1.5,
        2.5,
        False,
    ),
    (
        "75200000-0000-4000-8000-000000000010",
        "GES_01",
        "GESTION",
        "Rotación de cartera",
        "INGRESOS_OPERACIONALES / CUENTAS_COBRAR",
        "VECES",
        8.0,
        4.0,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000011",
        "GES_02",
        "GESTION",
        "Rotación de activo fijo",
        "INGRESOS_OPERACIONALES / ACTIVO_FIJO_NETO",
        "VECES",
        2.0,
        1.0,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000012",
        "GES_03",
        "GESTION",
        "Rotación de ventas",
        "INGRESOS_OPERACIONALES / ACTIVO_TOTAL",
        "VECES",
        1.0,
        0.5,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000013",
        "GES_04",
        "GESTION",
        "Periodo medio de cobranza",
        "CUENTAS_COBRAR * 365 / INGRESOS_OPERACIONALES",
        "DIAS",
        30.0,
        60.0,
        False,
    ),
    (
        "75200000-0000-4000-8000-000000000014",
        "GES_06",
        "GESTION",
        "Impacto de gastos de administración y ventas",
        "(GASTOS_ADMINISTRACION + GASTOS_VENTAS) / INGRESOS_OPERACIONALES",
        "PORCENTAJE",
        0.2,
        0.35,
        False,
    ),
    (
        "75200000-0000-4000-8000-000000000015",
        "GES_07",
        "GESTION",
        "Impacto de la carga financiera",
        "GASTOS_FINANCIEROS / INGRESOS_OPERACIONALES",
        "PORCENTAJE",
        0.05,
        0.1,
        False,
    ),
    (
        "75200000-0000-4000-8000-000000000016",
        "REN_01",
        "RENTABILIDAD",
        "Rentabilidad neta del activo",
        "UTILIDAD_NETA / ACTIVO_TOTAL",
        "PORCENTAJE",
        0.08,
        0.03,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000017",
        "REN_02",
        "RENTABILIDAD",
        "Margen bruto",
        "UTILIDAD_BRUTA / INGRESOS_OPERACIONALES",
        "PORCENTAJE",
        0.35,
        0.2,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000018",
        "REN_03",
        "RENTABILIDAD",
        "Margen operacional",
        "UTILIDAD_OPERACIONAL / INGRESOS_OPERACIONALES",
        "PORCENTAJE",
        0.15,
        0.05,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000019",
        "REN_04",
        "RENTABILIDAD",
        "Rentabilidad neta de ventas",
        "UTILIDAD_NETA / INGRESOS_OPERACIONALES",
        "PORCENTAJE",
        0.1,
        0.04,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000020",
        "REN_05",
        "RENTABILIDAD",
        "Rentabilidad operacional del patrimonio",
        "UTILIDAD_OPERACIONAL / PATRIMONIO",
        "PORCENTAJE",
        0.15,
        0.05,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000021",
        "REN_07",
        "RENTABILIDAD",
        "Rentabilidad operacional del activo",
        "UTILIDAD_OPERACIONAL / ACTIVO_TOTAL",
        "PORCENTAJE",
        0.1,
        0.04,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000022",
        "REN_08",
        "RENTABILIDAD",
        "ROE",
        "UTILIDAD_NETA / PATRIMONIO",
        "PORCENTAJE",
        0.15,
        0.06,
        True,
    ),
    (
        "75200000-0000-4000-8000-000000000023",
        "REN_09",
        "RENTABILIDAD",
        "ROA",
        "UTILIDAD_NETA / ACTIVO_TOTAL",
        "PORCENTAJE",
        0.08,
        0.03,
        True,
    ),
)


def upgrade() -> None:
    connection = op.get_bind()
    op.add_column("indicador", Column("umbral_bueno", Numeric(18, 6)), schema="public")
    op.add_column("indicador", Column("umbral_regular", Numeric(18, 6)), schema="public")
    op.add_column("indicador", Column("mejor_si_mayor", Boolean()), schema="public")
    op.alter_column("resultado_indicador", "valor", nullable=True, schema="public")
    op.add_column("resultado_indicador", Column("formula_snapshot", Text()), schema="public")
    op.add_column("resultado_indicador", Column("magnitudes_snapshot", JSONB()), schema="public")

    connection.execute(
        text(
            "ALTER TABLE public.resultado_indicador "
            "DISABLE TRIGGER trg_resultado_indicador_no_update"
        )
    )
    connection.execute(
        text(
            "UPDATE public.resultado_indicador result SET formula_snapshot=indicator.formula, "
            "magnitudes_snapshot=COALESCE((SELECT jsonb_agg(jsonb_build_object("
            "'codigo',magnitude.codigo,'version',magnitude.version,"
            "'expresion',magnitude.expresion) "
            "ORDER BY magnitude.codigo,magnitude.version) FROM public.magnitud_derivada magnitude "
            "WHERE magnitude.activo AND magnitude.formula_validada AND "
            "(magnitude.cluster_id IS NULL OR magnitude.cluster_id=record.cluster_id_snapshot)),"
            "'[]'::jsonb) FROM public.indicador indicator, public.registro_financiero record "
            "WHERE indicator.indicador_id=result.indicador_id "
            "AND record.registro_financiero_id=result.registro_financiero_id"
        )
    )
    connection.execute(
        text(
            "ALTER TABLE public.resultado_indicador "
            "ENABLE TRIGGER trg_resultado_indicador_no_update"
        )
    )
    op.alter_column("resultado_indicador", "formula_snapshot", nullable=False, schema="public")
    op.alter_column("resultado_indicador", "magnitudes_snapshot", nullable=False, schema="public")
    op.create_check_constraint(
        "unavailable_value",
        "resultado_indicador",
        "valor IS NOT NULL OR semaforo='NO_DISPONIBLE'",
        schema="public",
    )

    for identifier, code, name, expression in MAGNITUDES:
        id_collision = connection.execute(
            text("SELECT codigo FROM public.magnitud_derivada WHERE magnitud_derivada_id=:id"),
            {"id": identifier},
        ).scalar_one_or_none()
        if id_collision is not None and id_collision != code:
            raise RuntimeError(f"Reserved derived-magnitude ID conflicts with {id_collision}")
        code_collision = connection.execute(
            text(
                "SELECT magnitud_derivada_id FROM public.magnitud_derivada "
                "WHERE codigo=:codigo AND cluster_id IS NULL AND version='1.0'"
            ),
            {"codigo": code},
        ).scalar_one_or_none()
        if id_collision is not None or code_collision is not None:
            continue
        connection.execute(
            text(
                "INSERT INTO public.magnitud_derivada "
                "(magnitud_derivada_id,codigo,nombre,expresion,version,formula_validada,"
                "descripcion,activo) "
                "VALUES (:id,:codigo,:nombre,:expression,'1.0',true,"
                "'Compatibilidad con el cálculo financiero vigente.',true)"
            ),
            {"id": identifier, "codigo": code, "nombre": name, "expression": expression},
        )

    for row in INDICATORS:
        identifier, code, factor, name, formula, unit, good, regular, direction = row
        id_collision = connection.execute(
            text("SELECT codigo FROM public.indicador WHERE indicador_id=:id"),
            {"id": identifier},
        ).scalar_one_or_none()
        if id_collision is not None and id_collision != code:
            raise RuntimeError(f"Reserved indicator ID conflicts with {id_collision}")
        code_collision = connection.execute(
            text("SELECT indicador_id FROM public.indicador WHERE codigo=:code"),
            {"code": code},
        ).scalar_one_or_none()
        if id_collision is not None:
            continue
        if code_collision is not None:
            connection.execute(
                text(
                    "UPDATE public.indicador SET umbral_bueno=COALESCE(umbral_bueno,:good), "
                    "umbral_regular=COALESCE(umbral_regular,:regular), "
                    "mejor_si_mayor=COALESCE(mejor_si_mayor,:direction) WHERE codigo=:code"
                ),
                {"good": good, "regular": regular, "direction": direction, "code": code},
            )
            continue
        connection.execute(
            text(
                "INSERT INTO public.indicador "
                "(indicador_id,codigo,factor,nombre,descripcion,formula,formula_validada,"
                "interpretacion,unidad,fuente,fase,version_formula,peso_salud_financiera,activo,"
                "umbral_bueno,umbral_regular,mejor_si_mayor) "
                "VALUES (:id,:code,:factor,:name,:description,:formula,true,:interpretation,:unit,"
                "'Compatibilidad con el cálculo financiero vigente.','MVP','1.0',0.200,true,"
                ":good,:regular,:direction)"
            ),
            {
                "id": identifier,
                "code": code,
                "factor": factor,
                "name": name,
                "description": f"Indicador financiero {code}.",
                "formula": formula,
                "interpretation": name,
                "unit": unit,
                "good": good,
                "regular": regular,
                "direction": direction,
            },
        )


def downgrade() -> None:
    connection = op.get_bind()
    has_results = connection.scalar(
        text("SELECT EXISTS (SELECT 1 FROM public.resultado_indicador)")
    )
    if has_results:
        raise RuntimeError("Cannot drop immutable financial formula snapshots while results exist")
    seeded_ids = [row[0] for row in INDICATORS]
    references = connection.scalar(
        text(
            "SELECT EXISTS (SELECT 1 FROM public.benchmark_indicador "
            "WHERE indicador_id=ANY(CAST(:ids AS uuid[])) UNION ALL "
            "SELECT 1 FROM public.cluster_indicador WHERE indicador_id=ANY(CAST(:ids AS uuid[])))"
        ),
        {"ids": seeded_ids},
    )
    if references:
        raise RuntimeError(
            "Cannot remove seeded indicators referenced by benchmark or cluster config"
        )

    connection.execute(
        text("DELETE FROM public.indicador WHERE indicador_id=ANY(CAST(:ids AS uuid[]))"),
        {"ids": seeded_ids},
    )
    magnitude_ids = [row[0] for row in MAGNITUDES]
    connection.execute(
        text(
            "DELETE FROM public.magnitud_derivada "
            "WHERE magnitud_derivada_id=ANY(CAST(:ids AS uuid[]))"
        ),
        {"ids": magnitude_ids},
    )
    op.drop_constraint(
        "ck_resultado_indicador_unavailable_value",
        "resultado_indicador",
        schema="public",
    )
    op.drop_column("resultado_indicador", "magnitudes_snapshot", schema="public")
    op.drop_column("resultado_indicador", "formula_snapshot", schema="public")
    op.alter_column("resultado_indicador", "valor", nullable=False, schema="public")
    op.drop_column("indicador", "mejor_si_mayor", schema="public")
    op.drop_column("indicador", "umbral_regular", schema="public")
    op.drop_column("indicador", "umbral_bueno", schema="public")
