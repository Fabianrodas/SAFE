"""Month-by-month Ecuadorian hiring cost. Pure calculation: no database, no clock.

Cost is recognised in the month it is generated (accrual); the calendar shows when the
money leaves the company. Every amount is in cents and rounded on the running total, so
payments + pending always equals the total cost and the sum of its concepts.
"""

import unicodedata
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, localcontext
from typing import Any

TASA_PATRONAL = Decimal("11.15")
TASA_IECE_SECAP = Decimal("1.00")
TASA_PERSONAL = Decimal("9.45")
TASA_FONDOS_RESERVA = Decimal("8.33")
TASA_UTILIDADES = Decimal("15.00")
MESES_SIN_FONDOS = 12

_CIEN = Decimal(100)
_CENTAVO = Decimal("0.01")
_CERO = Decimal("0.00")

NOMBRES = {
    "SUELDO": "Sueldo",
    "APORTE_PATRONAL": "Aporte patronal al IESS",
    "IECE_SECAP": "IECE y SECAP",
    "APORTE_PERSONAL_ASUMIDO": "Aporte personal que asume la empresa",
    "DECIMO_TERCERO": "Décimo tercero",
    "DECIMO_CUARTO": "Décimo cuarto",
    "FONDOS_RESERVA": "Fondos de reserva",
    "OTROS_BENEFICIOS": "Otros beneficios",
    "RECLUTAMIENTO": "Reclutamiento y capacitación",
    "UTILIDADES": "Participación de utilidades",
    "APORTE_PERSONAL_DESCONTADO": "Aporte personal descontado del sueldo",
}
_RUBROS = [codigo for codigo in NOMBRES if codigo != "APORTE_PERSONAL_DESCONTADO"]
# Amounts paid to the IESS with the payroll form of the following month.
_PLANILLA_IESS = (
    "APORTE_PATRONAL",
    "IECE_SECAP",
    "APORTE_PERSONAL_ASUMIDO",
    "APORTE_PERSONAL_DESCONTADO",
)
_COSTA = {
    "el oro",
    "esmeraldas",
    "galapagos",
    "guayas",
    "los rios",
    "manabi",
    "santa elena",
    "santo domingo de los tsachilas",
}
_SIERRA = {
    "azuay",
    "bolivar",
    "canar",
    "carchi",
    "chimborazo",
    "cotopaxi",
    "imbabura",
    "loja",
    "morona santiago",
    "napo",
    "orellana",
    "pastaza",
    "pichincha",
    "sucumbios",
    "tungurahua",
    "zamora chinchipe",
}


@dataclass(frozen=True)
class EntradaContratacion:
    personas: int
    sueldo: Decimal
    meses: int
    sbu: Decimal
    inicio: date
    region: str
    region_estimada: bool = False
    reclutamiento: Decimal = Decimal(0)
    otros_beneficios: Decimal = Decimal(0)
    ingreso_mensual: Decimal = Decimal(0)
    meses_rampa: int = 1
    aporte_asumido: bool = False
    decimos_acumulados: bool = False
    meses_previos: int = 0
    reparte_utilidades: bool = False


def region_decimo_cuarto(provincia: str | None) -> tuple[str, bool]:
    """Payment calendar for the province, and whether it had to be assumed."""
    sin_tildes = unicodedata.normalize("NFKD", provincia or "").encode("ascii", "ignore").decode()
    clave = " ".join(sin_tildes.lower().split())
    if clave in _COSTA:
        return "COSTA", False
    return "SIERRA", clave not in _SIERRA


def sumar_meses(fecha: date, meses: int) -> date:
    indice = fecha.year * 12 + fecha.month - 1 + meses
    return date(indice // 12, indice % 12 + 1, 1)


def _redondear(valor: Decimal) -> Decimal:
    return valor.quantize(_CENTAVO, rounding=ROUND_HALF_UP)


def _en_centavos(meses: int, valor_del_mes: Callable[[int], Decimal]) -> list[Decimal]:
    """Monthly cents whose running total never drifts from the exact one."""
    serie: list[Decimal] = []
    exacto = Decimal(0)
    anterior = _CERO
    for mes in range(1, meses + 1):
        exacto += valor_del_mes(mes)
        acumulado = _redondear(exacto)
        serie.append(acumulado - anterior)
        anterior = acumulado
    return serie


def calcular_contratacion(entrada: EntradaContratacion) -> dict[str, Any]:
    with localcontext() as contexto:
        contexto.prec = 50
        return _calcular(entrada)


def _calcular(e: EntradaContratacion) -> dict[str, Any]:
    n = Decimal(e.personas)
    aporte_personal = e.sueldo * TASA_PERSONAL / _CIEN
    # Art. 95 CT: the personal contribution assumed by the employer is remuneration.
    remuneracion = e.sueldo + (aporte_personal if e.aporte_asumido else 0)
    periodos = [sumar_meses(e.inicio, i) for i in range(e.meses)]
    primer_mes_fondos = max(1, MESES_SIN_FONDOS - e.meses_previos + 1)

    def fijo(valor: Decimal) -> list[Decimal]:
        return _en_centavos(e.meses, lambda _: valor * n)

    cero = [_CERO] * e.meses
    costo: dict[str, list[Decimal]] = {
        "SUELDO": fijo(e.sueldo),
        "APORTE_PATRONAL": fijo(e.sueldo * TASA_PATRONAL / _CIEN),
        "IECE_SECAP": fijo(e.sueldo * TASA_IECE_SECAP / _CIEN),
        "APORTE_PERSONAL_ASUMIDO": fijo(aporte_personal) if e.aporte_asumido else cero,
        "DECIMO_TERCERO": fijo(remuneracion / 12),
        "DECIMO_CUARTO": fijo(e.sbu / 12),
        "FONDOS_RESERVA": _en_centavos(
            e.meses,
            lambda mes: (
                remuneracion * TASA_FONDOS_RESERVA / _CIEN * n
                if mes >= primer_mes_fondos
                else Decimal(0)
            ),
        ),
        "OTROS_BENEFICIOS": fijo(e.otros_beneficios),
        "RECLUTAMIENTO": _en_centavos(
            e.meses, lambda mes: e.reclutamiento if mes == 1 else Decimal(0)
        ),
    }
    ingresos = _en_centavos(
        e.meses,
        lambda mes: e.ingreso_mensual * n * min(Decimal(mes) / e.meses_rampa, Decimal(1)),
    )
    costo["UTILIDADES"] = _utilidades(e, periodos, costo, ingresos)

    costo_mensual = [sum((costo[r][i] for r in _RUBROS), _CERO) for i in range(e.meses)]
    total = sum(costo_mensual, _CERO)
    total_ingresos = sum(ingresos, _CERO)
    pagos = _pagos(e, periodos, costo, fijo(aporte_personal))
    pagado = sum((sum(mes.values(), _CERO) for mes in pagos), _CERO)

    saldo = _CERO
    saldos: list[Decimal] = []
    for ingreso, gasto in zip(ingresos, costo_mensual, strict=True):
        saldo += ingreso - gasto
        saldos.append(saldo)
    recuperacion = None
    for mes in range(e.meses, 0, -1):
        if saldos[mes - 1] < 0:
            break
        recuperacion = mes

    laboral = total - sum(costo["RECLUTAMIENTO"], _CERO) - sum(costo["UTILIDADES"], _CERO)
    descuento = _CERO if e.aporte_asumido else _redondear(aporte_personal)
    decimos = _CERO if e.decimos_acumulados else _redondear(remuneracion / 12 + e.sbu / 12)
    neto = _redondear(e.sueldo) - descuento
    fondos = _redondear(remuneracion * TASA_FONDOS_RESERVA / _CIEN)

    return {
        "costo_total": total,
        "ingreso_total": total_ingresos,
        "impacto_neto": total_ingresos - total,
        "costo_mensual_promedio": laboral / (e.meses * n),
        "meses_con_fondos": max(0, e.meses - primer_mes_fondos + 1),
        "detalle": {
            "version": 1,
            "inicio": periodos[0].isoformat(),
            "region": e.region,
            "region_estimada": e.region_estimada,
            "aporte_asumido": e.aporte_asumido,
            "decimos_acumulados": e.decimos_acumulados,
            "mes_inicio_fondos": primer_mes_fondos,
            "mes_recuperacion": recuperacion,
            "total": str(total),
            "total_por_anio": [str(v) for v in _por_anio(costo_mensual)],
            "queda_por_pagar": str(total - pagado),
            "rubros": [
                {
                    "codigo": codigo,
                    "nombre": NOMBRES[codigo],
                    "por_anio": [str(v) for v in _por_anio(costo[codigo])],
                    "total": str(sum(costo[codigo], _CERO)),
                }
                for codigo in _RUBROS
                # The reserve fund always shows, so a one-year run explains its zero.
                if any(costo[codigo]) or codigo == "FONDOS_RESERVA"
            ],
            "calendario": [
                {
                    "mes": i + 1,
                    "periodo": periodos[i].isoformat(),
                    "ingreso": str(ingresos[i]),
                    "costo": str(costo_mensual[i]),
                    "pago": str(sum(pagos[i].values(), _CERO)),
                    "conceptos": [
                        {"codigo": c, "nombre": NOMBRES[c], "valor": str(pagos[i][c])}
                        for c in NOMBRES
                        if pagos[i].get(c)
                    ],
                }
                for i in range(e.meses)
            ],
            "colaborador": {
                "sueldo": str(_redondear(e.sueldo)),
                "descuento_iess": str(descuento),
                "decimos_mensuales": str(decimos),
                "fondos_reserva": str(fondos),
                "recibe_al_inicio": str(
                    neto + decimos + (fondos if primer_mes_fondos == 1 else _CERO)
                ),
                "recibe_con_fondos": str(neto + decimos + fondos),
            },
        },
    }


def _por_anio(serie: list[Decimal]) -> list[Decimal]:
    return [sum(serie[i : i + 12], _CERO) for i in range(0, len(serie), 12)]


def _utilidades(
    e: EntradaContratacion,
    periodos: list[date],
    costo: dict[str, list[Decimal]],
    ingresos: list[Decimal],
) -> list[Decimal]:
    """15 % of each calendar year's extra profit, recognised in its last simulated month."""
    serie = [_CERO] * e.meses
    if not e.reparte_utilidades:
        return serie
    ganancia: dict[int, Decimal] = defaultdict(lambda: _CERO)
    ultimo: dict[int, int] = {}
    for i, periodo in enumerate(periodos):
        ganancia[periodo.year] += ingresos[i] - sum((s[i] for s in costo.values()), _CERO)
        ultimo[periodo.year] = i
    for anio, valor in ganancia.items():
        if valor > 0:
            serie[ultimo[anio]] = _redondear(valor * TASA_UTILIDADES / _CIEN)
    return serie


def _pagos(
    e: EntradaContratacion,
    periodos: list[date],
    costo: dict[str, list[Decimal]],
    descontado: list[Decimal],
) -> list[dict[str, Decimal]]:
    """What leaves the bank account each month, by concept."""
    pagos: list[dict[str, Decimal]] = []
    pendiente: dict[str, Decimal] = defaultdict(lambda: _CERO)
    mes_decimo = {"DECIMO_TERCERO": 12, "DECIMO_CUARTO": 3 if e.region == "COSTA" else 8}
    for i, periodo in enumerate(periodos):
        mes: dict[str, Decimal] = {}
        # Amounts generated in earlier months that fall due now.
        for codigo in _PLANILLA_IESS:
            mes[codigo] = pendiente.pop(codigo, _CERO)
        for codigo, mes_pago in (*mes_decimo.items(), ("UTILIDADES", 4)):
            if periodo.month == mes_pago:
                mes[codigo] = pendiente.pop(codigo, _CERO)

        retenido = _CERO if e.aporte_asumido else descontado[i]
        mes["SUELDO"] = costo["SUELDO"][i] - retenido
        pendiente["APORTE_PERSONAL_DESCONTADO"] += retenido
        for codigo in ("APORTE_PATRONAL", "IECE_SECAP", "APORTE_PERSONAL_ASUMIDO", "UTILIDADES"):
            pendiente[codigo] += costo[codigo][i]
        for codigo in mes_decimo:
            if e.decimos_acumulados:
                pendiente[codigo] += costo[codigo][i]
            else:
                mes[codigo] = costo[codigo][i]
        for codigo in ("FONDOS_RESERVA", "OTROS_BENEFICIOS", "RECLUTAMIENTO"):
            mes[codigo] = costo[codigo][i]
        pagos.append(mes)
    return pagos
