"""Seed the two initial simulation scenarios (D65).

Contratación de personal y Aumento de ventas pasan del cálculo en el navegador
al catálogo del backend como configuración inicial editable por el Admin. Las
fórmulas son formas cerradas (solo + - * /) equivalentes al cálculo mes a mes
anterior. Nunca sobrescribe escenarios existentes con el mismo código.
"""

from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from alembic import op

revision: str = "0035_initial_sim_scenarios"
down_revision: str | None = "0034_account_deletion_requests"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

HIRING_ID = "6a1c2f40-0d35-4c35-9e01-000000000001"
SALES_ID = "6a1c2f40-0d35-4c35-9e01-000000000002"

# Costo mensual por persona: salario + aporte patronal 11,15 % + décimo tercero
# (S/12) + décimo cuarto (SBU 460/12) + fondos de reserva (%) + otros beneficios.
_MONTHLY = (
    "(salarioMensual * 1.1115 + salarioMensual / 12 + 460 / 12"
    " + salarioMensual * porcentajeFondosReserva / 100 + otrosBeneficios)"
)
# Rampa lineal hasta la productividad plena: exacta porque mesesSimular (12..24)
# nunca es menor que mesesProductividadPlena (1..12).
_HIRING_INCOME = (
    "numeroContrataciones * ingresoAdicionalEsperado"
    " * (mesesSimular - (mesesProductividadPlena - 1) / 2)"
)
_HIRING_COST = f"{_MONTHLY} * numeroContrataciones * mesesSimular + costoReclutamiento"
# Crecimiento lineal: el mes t vende base * g% * t; la suma es base * g% * M(M+1)/2.
_SALES_INCOME = (
    "ingresosMensualesBase * incrementoPct / 100 * mesesSimular * (mesesSimular + 1) / 2"
)
_SALES_COST = (
    f"({_SALES_INCOME}) * pctCostoVariable / 100"
    " + gastoOperativoAdicional * mesesSimular + inversionInicial"
)

SCENARIOS: list[dict[str, Any]] = [
    {
        "id": HIRING_ID,
        "codigo": "CONTRATACION_PERSONAL",
        "nombre": "Contratación de personal",
        "categoria": "LABORAL",
        "descripcion": (
            "Evalúa el costo total y el impacto de contratar nuevo personal antes de decidir."
        ),
        "variables": [
            ("numeroContrataciones", "Número de contrataciones", "NUMERO", "personas", 1, 50, None),
            (
                "salarioMensual",
                "Salario mensual por persona",
                "MONEDA",
                "USD",
                460,
                None,
                "Mínimo referencial: SBU USD 460.",
            ),
            (
                "mesesSimular",
                "Meses a simular",
                "NUMERO",
                "meses",
                12,
                24,
                "Desde 12 meses, para cubrir el periodo de rampa.",
            ),
            (
                "costoReclutamiento",
                "Costo de reclutamiento y capacitación inicial",
                "MONEDA",
                "USD",
                0,
                None,
                "Se aplica una sola vez, en el primer mes.",
            ),
            (
                "otrosBeneficios",
                "Otros beneficios mensuales por persona",
                "MONEDA",
                "USD",
                0,
                None,
                None,
            ),
            (
                "porcentajeFondosReserva",
                "Fondos de reserva",
                "PORCENTAJE",
                "%",
                0,
                8.33,
                "8,33 % si aplica (desde el segundo año de relación laboral); 0 si no.",
            ),
            (
                "ingresoAdicionalEsperado",
                "Ingreso adicional mensual esperado por contratación",
                "MONEDA",
                "USD",
                0,
                None,
                None,
            ),
            (
                "mesesProductividadPlena",
                "Meses hasta alcanzar productividad plena",
                "NUMERO",
                "meses",
                1,
                12,
                None,
            ),
        ],
        "results": [
            (
                "COSTO_MENSUAL_CONTRATACION",
                "Costo mensual por contratación",
                _MONTHLY,
                (
                    "Salario, aporte patronal IESS 11,15 %, décimos y fondos de reserva, "
                    "sin reclutamiento."
                ),
            ),
            (
                "COSTO_TOTAL",
                "Costo total del periodo",
                _HIRING_COST,
                "Costo mensual por persona durante el periodo más el reclutamiento inicial.",
            ),
            (
                "INGRESO_ADICIONAL",
                "Ingreso adicional proyectado",
                _HIRING_INCOME,
                "Ingreso esperado con una rampa lineal hasta la productividad plena.",
            ),
            (
                "IMPACTO_NETO",
                "Impacto neto en utilidad",
                f"({_HIRING_INCOME}) - ({_HIRING_COST})",
                "Ingreso adicional menos costo total del periodo.",
            ),
        ],
    },
    {
        "id": SALES_ID,
        "codigo": "AUMENTO_VENTAS",
        "nombre": "Aumento de ventas",
        "categoria": "FINANCIERO",
        "descripcion": (
            "Proyecta el impacto de un incremento sostenido en ventas sobre tu utilidad."
        ),
        "variables": [
            (
                "ingresosMensualesBase",
                "Ingresos mensuales actuales",
                "MONEDA",
                "USD",
                0,
                None,
                "Se sugiere el valor de tu último registro financiero vigente.",
            ),
            ("incrementoPct", "% de incremento mensual de ventas", "PORCENTAJE", "%", 0, 50, None),
            ("mesesSimular", "Meses a simular", "NUMERO", "meses", 1, 24, None),
            (
                "inversionInicial",
                "Inversión inicial en marketing",
                "MONEDA",
                "USD",
                0,
                None,
                "Se aplica una sola vez, en el primer mes.",
            ),
            (
                "gastoOperativoAdicional",
                "Gasto operativo adicional mensual",
                "MONEDA",
                "USD",
                0,
                None,
                None,
            ),
            (
                "pctCostoVariable",
                "% del incremento que genera costo variable adicional",
                "PORCENTAJE",
                "%",
                0,
                100,
                "Se sugiere según tu costo de ventas actual.",
            ),
        ],
        "results": [
            (
                "INGRESO_ADICIONAL",
                "Ingreso adicional proyectado",
                _SALES_INCOME,
                "Crecimiento lineal (no compuesto) acumulado durante el periodo.",
            ),
            (
                "COSTO_TOTAL",
                "Costo total del periodo",
                _SALES_COST,
                "Costo variable del incremento, gasto adicional mensual e inversión inicial.",
            ),
            (
                "IMPACTO_NETO",
                "Impacto neto en utilidad",
                f"({_SALES_INCOME}) - ({_SALES_COST})",
                "Ingreso adicional menos costo total del periodo.",
            ),
        ],
    },
]


def upgrade() -> None:
    connection = op.get_bind()
    for scenario in SCENARIOS:
        inserted = connection.execute(
            sa.text(
                "INSERT INTO public.escenario_simulacion "
                "(escenario_id,codigo,nombre,categoria,descripcion,activo) "
                "VALUES (CAST(:id AS uuid),:codigo,:nombre,"
                "CAST(:categoria AS public.categoria_escenario_enum),:descripcion,true) "
                "ON CONFLICT (codigo) DO NOTHING RETURNING escenario_id"
            ),
            {key: scenario[key] for key in ("id", "codigo", "nombre", "categoria", "descripcion")},
        ).scalar_one_or_none()
        if inserted is None:
            # El Admin ya tiene un escenario con este código: no se toca.
            continue
        for order, (code, name, kind, unit, minimum, maximum, description) in enumerate(
            scenario["variables"], start=1
        ):
            connection.execute(
                sa.text(
                    "INSERT INTO public.variable_escenario "
                    "(escenario_id,codigo,nombre,descripcion,tipo_dato,unidad,valor_minimo,"
                    "valor_maximo,obligatoria,orden_visualizacion) VALUES (CAST(:scenario AS uuid),"
                    ":code,:name,:description,CAST(:kind AS public.tipo_variable_escenario_enum),"
                    ":unit,:minimum,:maximum,true,:order)"
                ),
                {
                    "scenario": scenario["id"],
                    "code": code,
                    "name": name,
                    "description": description,
                    "kind": kind,
                    "unit": unit,
                    "minimum": minimum,
                    "maximum": maximum,
                    "order": order,
                },
            )
        for order, (code, name, formula, description) in enumerate(scenario["results"], start=1):
            connection.execute(
                sa.text(
                    "INSERT INTO public.resultado_escenario "
                    "(escenario_id,codigo,nombre,descripcion,formula,formula_validada,tipo_resultado,"
                    "unidad,orden_visualizacion) VALUES (CAST(:scenario AS uuid),:code,:name,"
                    ":description,:formula,true,"
                    "CAST('MONEDA' AS public.tipo_resultado_escenario_enum),'USD',:order)"
                ),
                {
                    "scenario": scenario["id"],
                    "code": code,
                    "name": name,
                    "description": description,
                    "formula": formula,
                    "order": order,
                },
            )


def downgrade() -> None:
    connection = op.get_bind()
    ids = [HIRING_ID, SALES_ID]
    used = connection.execute(
        sa.text(
            "SELECT count(*) FROM public.simulacion WHERE escenario_id = ANY(CAST(:ids AS uuid[]))"
        ),
        {"ids": ids},
    ).scalar_one()
    if used:
        raise RuntimeError(
            "Hay simulaciones que usan los escenarios iniciales; "
            "no se borran para conservar su historial."
        )
    for table in ("resultado_escenario", "variable_escenario", "escenario_simulacion"):
        connection.execute(
            sa.text(f"DELETE FROM public.{table} WHERE escenario_id = ANY(CAST(:ids AS uuid[]))"),  # noqa: S608
            {"ids": ids},
        )
