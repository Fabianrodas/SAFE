"""Seed canonical financial input concepts and complementary field mapping."""

from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0011_financial_input_concepts"
down_revision: str | None = "0010_payment_checkout"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# codigo, nombre, bloque, unidad, tipo, universal, orden, min
CONCEPTS = (
    ("EFECTIVO", "Efectivo y equivalentes", "ACTIVO", "USD", "NUMERICO", True, 10, 0),
    ("CUENTAS_COBRAR", "Cuentas por cobrar", "ACTIVO", "USD", "NUMERICO", True, 20, 0),
    ("INVENTARIOS", "Inventarios", "ACTIVO", "USD", "NUMERICO", False, 30, 0),
    (
        "OTROS_ACTIVOS_CORRIENTES",
        "Otros activos corrientes",
        "ACTIVO",
        "USD",
        "NUMERICO",
        True,
        40,
        0,
    ),
    ("ACTIVO_FIJO_NETO", "Activo fijo neto", "ACTIVO", "USD", "NUMERICO", True, 50, 0),
    (
        "OTROS_ACTIVOS_NO_CORRIENTES",
        "Otros activos no corrientes",
        "ACTIVO",
        "USD",
        "NUMERICO",
        True,
        60,
        0,
    ),
    ("CUENTAS_PAGAR", "Cuentas por pagar", "PASIVO", "USD", "NUMERICO", True, 110, 0),
    ("DEUDA_CORTO_PLAZO", "Deuda a corto plazo", "PASIVO", "USD", "NUMERICO", True, 120, 0),
    (
        "OTROS_PASIVOS_CORRIENTES",
        "Otros pasivos corrientes",
        "PASIVO",
        "USD",
        "NUMERICO",
        True,
        130,
        0,
    ),
    ("DEUDA_LARGO_PLAZO", "Deuda a largo plazo", "PASIVO", "USD", "NUMERICO", True, 140, 0),
    (
        "OTROS_PASIVOS_NO_CORRIENTES",
        "Otros pasivos no corrientes",
        "PASIVO",
        "USD",
        "NUMERICO",
        True,
        150,
        0,
    ),
    ("CAPITAL_SOCIAL", "Capital social", "PATRIMONIO", "USD", "NUMERICO", True, 210, 0),
    (
        "RESULTADOS_ACUMULADOS",
        "Resultados acumulados",
        "PATRIMONIO",
        "USD",
        "NUMERICO",
        True,
        220,
        None,
    ),
    (
        "INGRESOS_OPERACIONALES",
        "Ingresos operacionales",
        "INGRESO",
        "USD",
        "NUMERICO",
        True,
        310,
        0,
    ),
    ("OTROS_INGRESOS", "Otros ingresos", "INGRESO", "USD", "NUMERICO", True, 320, 0),
    ("COSTO_VENTAS", "Costo de ventas", "COSTO", "USD", "NUMERICO", True, 410, 0),
    ("GASTOS_ADMINISTRACION", "Gastos de administración", "GASTO", "USD", "NUMERICO", True, 510, 0),
    ("GASTOS_VENTAS", "Gastos de ventas", "GASTO", "USD", "NUMERICO", True, 520, 0),
    (
        "OTROS_GASTOS_OPERACIONALES",
        "Otros gastos operacionales",
        "GASTO",
        "USD",
        "NUMERICO",
        True,
        530,
        0,
    ),
    ("GASTOS_FINANCIEROS", "Gastos financieros", "GASTO", "USD", "NUMERICO", True, 540, 0),
    ("IMPUESTO_RENTA", "Impuesto a la renta", "GASTO", "USD", "NUMERICO", True, 550, 0),
    ("FLUJO_OPERACION", "Flujo de operación", "FLUJO_EFECTIVO", "USD", "NUMERICO", True, 610, None),
    ("FLUJO_INVERSION", "Flujo de inversión", "FLUJO_EFECTIVO", "USD", "NUMERICO", True, 620, None),
    (
        "FLUJO_FINANCIAMIENTO",
        "Flujo de financiamiento",
        "FLUJO_EFECTIVO",
        "USD",
        "NUMERICO",
        True,
        630,
        None,
    ),
    ("COMPRAS_PERIODO", "Compras del periodo", "COMPLEMENTARIO", "USD", "NUMERICO", True, 710, 0),
    ("CAPEX", "Inversión en activos (CAPEX)", "COMPLEMENTARIO", "USD", "NUMERICO", True, 720, 0),
    ("DEPRECIACION", "Depreciación del periodo", "COMPLEMENTARIO", "USD", "NUMERICO", True, 730, 0),
    (
        "NUMERO_EMPLEADOS_PERIODO",
        "Número de empleados",
        "COMPLEMENTARIO",
        "PERSONAS",
        "ENTERO",
        True,
        740,
        0,
    ),
    ("COSTO_LABORAL", "Costo laboral", "COMPLEMENTARIO", "USD", "NUMERICO", True, 750, 0),
    (
        "GASTO_ID",
        "Gasto en investigación y desarrollo",
        "COMPLEMENTARIO",
        "USD",
        "NUMERICO",
        True,
        760,
        0,
    ),
    (
        "UNIDADES_VENDIDAS",
        "Unidades vendidas",
        "COMPLEMENTARIO",
        "UNIDADES",
        "NUMERICO",
        True,
        770,
        0,
    ),
)

CONCEPT_IDS = tuple(f"77000000-0000-4000-8000-{index:012d}" for index in range(1, 32))


def upgrade() -> None:
    connection = op.get_bind()
    conflict = connection.scalar(
        text(
            "SELECT EXISTS (SELECT 1 FROM public.concepto_financiero "
            "WHERE codigo=ANY(CAST(:codes AS text[])) "
            "OR concepto_financiero_id=ANY(CAST(:ids AS uuid[])))"
        ),
        {"codes": [row[0] for row in CONCEPTS], "ids": list(CONCEPT_IDS)},
    )
    if conflict:
        raise RuntimeError("UE-S4-01 financial concept codes or reserved IDs already exist")
    rows = [
        {
            "id": concept_id,
            "code": code,
            "name": name,
            "block": block,
            "unit": unit,
            "data_type": data_type,
            "universal": universal,
            "order": order,
            "rule": "{}" if minimum is None else f'{{"min": {minimum}}}',
        }
        for concept_id, (code, name, block, unit, data_type, universal, order, minimum) in zip(
            CONCEPT_IDS, CONCEPTS, strict=True
        )
    ]
    connection.execute(
        text(
            "INSERT INTO public.concepto_financiero "
            "(concepto_financiero_id,codigo,nombre,bloque,tipo_dato,unidad,es_universal,"
            "obligatorio,regla_validacion,orden_visualizacion,activo) "
            "VALUES (:id,:code,:name,:block,:data_type,:unit,:universal,false,"
            "CAST(:rule AS jsonb),:order,true)"
        ),
        rows,
    )
    connection.execute(
        text(
            "INSERT INTO public.cluster_concepto_financiero "
            "(cluster_id,concepto_financiero_id,obligatorio) "
            "SELECT cluster.cluster_id, concept.concepto_financiero_id, "
            "cluster.codigo IN ('MANUFACTURA','COMERCIO') "
            "FROM public.cluster_industria cluster "
            "CROSS JOIN public.concepto_financiero concept "
            "WHERE cluster.codigo IN ('MANUFACTURA','COMERCIO','SERVICIOS') "
            "AND concept.codigo='INVENTARIOS'"
        )
    )
    connection.exec_driver_sql(
        """DO $$ BEGIN
        IF (SELECT count(*) FROM public.cluster_concepto_financiero cc
            JOIN public.concepto_financiero c USING (concepto_financiero_id)
            WHERE c.codigo='INVENTARIOS') <> 3
        THEN RAISE EXCEPTION 'UE-S4-01 required industry clusters are missing'; END IF;
        END $$"""
    )


def downgrade() -> None:
    connection = op.get_bind()
    referenced = connection.scalar(
        text(
            "SELECT EXISTS (SELECT 1 FROM public.valor_financiero "
            "WHERE concepto_financiero_id=ANY(CAST(:ids AS uuid[])))"
        ),
        {"ids": list(CONCEPT_IDS)},
    )
    if referenced:
        raise RuntimeError("Cannot remove UE-S4-01 concepts referenced by financial values")
    connection.execute(
        text(
            "DELETE FROM public.cluster_concepto_financiero "
            "WHERE concepto_financiero_id=ANY(CAST(:ids AS uuid[]))"
        ),
        {"ids": list(CONCEPT_IDS)},
    )
    connection.execute(
        text(
            "DELETE FROM public.concepto_financiero "
            "WHERE concepto_financiero_id=ANY(CAST(:ids AS uuid[]))"
        ),
        {"ids": list(CONCEPT_IDS)},
    )
