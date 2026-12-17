"""Official chart of accounts and the names accountants use for each SAFE concept.

Codes come from the chart published by the Superintendencia de Compañías. Reserves are part of
accumulated results and the 15 % workers' share travels with income tax, because SAFE has no
separate concept for them and net income must still match.
"""

import re
import unicodedata

from app.modules.finance.drafts import FINANCIAL_CLOSE_REQUIRED_CODES, NO_ACTIVITY_BALANCE_CODES

OMITIR = "OMITIR"
CONCEPTOS = FINANCIAL_CLOSE_REQUIRED_CODES
CONCEPTOS_BALANCE = NO_ACTIVITY_BALANCE_CODES
CONCEPTOS_RESULTADOS = CONCEPTOS - CONCEPTOS_BALANCE
ACTIVOS = frozenset(
    {
        "EFECTIVO",
        "CUENTAS_COBRAR",
        "INVENTARIOS",
        "OTROS_ACTIVOS_CORRIENTES",
        "ACTIVO_FIJO_NETO",
        "OTROS_ACTIVOS_NO_CORRIENTES",
    }
)
INGRESOS = frozenset({"INGRESOS_OPERACIONALES", "OTROS_INGRESOS"})
# Optional SAFE fields already contained in costs and expenses; they never add to net income.
INFORMATIVOS = frozenset({"DEPRECIACION", "COSTO_LABORAL"})

NOMBRES_SAFE = {
    "EFECTIVO": "Efectivo y equivalentes",
    "CUENTAS_COBRAR": "Cuentas por cobrar",
    "INVENTARIOS": "Inventarios",
    "OTROS_ACTIVOS_CORRIENTES": "Otros activos corrientes",
    "ACTIVO_FIJO_NETO": "Activo fijo neto",
    "OTROS_ACTIVOS_NO_CORRIENTES": "Otros activos no corrientes",
    "CUENTAS_PAGAR": "Cuentas por pagar",
    "DEUDA_CORTO_PLAZO": "Deuda a corto plazo",
    "OTROS_PASIVOS_CORRIENTES": "Otros pasivos corrientes",
    "DEUDA_LARGO_PLAZO": "Deuda a largo plazo",
    "OTROS_PASIVOS_NO_CORRIENTES": "Otros pasivos no corrientes",
    "CAPITAL_SOCIAL": "Capital social",
    "RESULTADOS_ACUMULADOS": "Resultados acumulados",
    "INGRESOS_OPERACIONALES": "Ingresos operacionales",
    "OTROS_INGRESOS": "Otros ingresos",
    "COSTO_VENTAS": "Costo de ventas",
    "GASTOS_ADMINISTRACION": "Gastos de administración",
    "GASTOS_VENTAS": "Gastos de ventas",
    "OTROS_GASTOS_OPERACIONALES": "Otros gastos operacionales",
    "GASTOS_FINANCIEROS": "Gastos financieros",
    "IMPUESTO_RENTA": "Impuesto a la renta",
}

# The longest matching prefix wins.
CODIGOS = {
    "10101": "EFECTIVO",
    "10102": "OTROS_ACTIVOS_CORRIENTES",
    **dict.fromkeys(("1010205", "1010206", "1010207", "1010208", "1010209"), "CUENTAS_COBRAR"),
    "10103": "INVENTARIOS",
    **dict.fromkeys(
        ("10104", "10105", "10106", "10107", "10108"),
        "OTROS_ACTIVOS_CORRIENTES",
    ),
    "10201": "ACTIVO_FIJO_NETO",
    **dict.fromkeys(
        ("10202", "10203", "10204", "10205", "10206", "10207"), "OTROS_ACTIVOS_NO_CORRIENTES"
    ),
    "20103": "CUENTAS_PAGAR",
    **dict.fromkeys(("20102", "20104", "20106"), "DEUDA_CORTO_PLAZO"),
    **dict.fromkeys(
        ("20101", "20105", "20107", "20108", "20109", "20110", "20111", "20112", "20113"),
        "OTROS_PASIVOS_CORRIENTES",
    ),
    **dict.fromkeys(("20201", "20203", "20205"), "DEUDA_LARGO_PLAZO"),
    **dict.fromkeys(
        ("20202", "20204", "20206", "20207", "20208", "20209", "20210"),
        "OTROS_PASIVOS_NO_CORRIENTES",
    ),
    **dict.fromkeys(("301", "302", "303"), "CAPITAL_SOCIAL"),
    **dict.fromkeys(("304", "305", "306", "307"), "RESULTADOS_ACUMULADOS"),
    "41": "INGRESOS_OPERACIONALES",
    "43": "OTROS_INGRESOS",
    "51": "COSTO_VENTAS",
    "5201": "GASTOS_VENTAS",
    "5202": "GASTOS_ADMINISTRACION",
    "5203": "GASTOS_FINANCIEROS",
    "5204": "OTROS_GASTOS_OPERACIONALES",
    **dict.fromkeys(("61", "63", "65", "66"), "IMPUESTO_RENTA"),
}
# Subtotals, other comprehensive income, earnings per share and cash flows.
CODIGOS_INFORMATIVOS = re.compile(r"^(42|60|62|64|67|73|75|77|79|8|9)")
CODIGOS_QUE_RESTAN = (
    "1010204",
    "1010209",
    "1010313",
    "1020112",
    "1020113",
    "102011402",
    "102011403",
    "1020203",
    "1020204",
    "1020304",
    "1020305",
    "1020306",
    "1020404",
    "1020405",
    "30102",
    "30602",
    "30702",
    "4110",
    "4111",
    "4112",
    "4113",
    "66",
)
# Codes with these names show that the file follows the official chart and not its own one.
ANCLAS_BALANCE = {
    "101": r"activos? corrientes?",
    "102": r"activos? no corrientes?",
    "10101": r"efectivo",
    "10103": r"inventario",
    "10201": r"propiedad",
    "201": r"pasivos? corrientes?",
    "202": r"pasivos? no corrientes?",
    "301": r"capital",
}
ANCLAS_RESULTADOS = {
    "5201": r"ventas?",
    "5202": r"administra",
    "5203": r"financier",
    "61": r"trabajador",
}


_CODIGOS_DEPRECIACION = ("510401", "520121", "520221")
_CODIGOS_LABORALES = (
    "5102",
    "5103",
    *(f"5201{n:02}" for n in range(1, 5)),
    *(f"5202{n:02}" for n in range(1, 5)),
)


def informativo(codigo: str, nombre: str) -> str | None:
    """Optional field fed by a cost or expense account."""
    if codigo.startswith(_CODIGOS_DEPRECIACION) or nombre.startswith("depreciacion"):
        return "DEPRECIACION"
    if codigo.startswith(_CODIGOS_LABORALES) or re.search(
        r"\b(sueldos?|salarios?|remuneracion(es)?|beneficios sociales|aporte patronal"
        r"|fondos? de reserva|decimo|vacaciones|mano de obra)\b",
        nombre,
    ):
        return "COSTO_LABORAL"
    return None


def normalizar(texto: str) -> str:
    plano = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9%]+", " ", plano).split())


_ETIQUETAS = {normalizar(nombre): codigo for codigo, nombre in NOMBRES_SAFE.items()}

# Headings: (pattern over the whole name, section, concept shared by what follows).
_SECCIONES: tuple[tuple[re.Pattern[str], str, str | None], ...] = tuple(
    (re.compile(rf"^(?:{patron})$"), seccion, concepto)
    for patron, seccion, concepto in (
        (r"activos?", "ACTIVO", None),
        (r"activos? (corrientes?|circulantes?|a corto plazo)", "ACTIVO_CORRIENTE", None),
        (r"activos? (no corrientes?|a largo plazo)", "ACTIVO_NO_CORRIENTE", None),
        (
            r"(activos? fijos?|propiedad(es)? planta y equipos?)( netos?)?",
            "ACTIVO_NO_CORRIENTE",
            "ACTIVO_FIJO_NETO",
        ),
        (r"pasivos?", "PASIVO", None),
        (r"pasivos? (corrientes?|circulantes?|a corto plazo)", "PASIVO_CORRIENTE", None),
        (r"pasivos? (no corrientes?|a largo plazo)", "PASIVO_NO_CORRIENTE", None),
        (r"patrimonio( neto)?( de los accionistas| de los socios)?", "PATRIMONIO", None),
        (
            r"ingresos|ingresos (operacionales|operativos|ordinarios|por ventas)"
            r"|ingresos (de|por) actividades ordinarias|ventas( netas)?",
            "INGRESOS",
            "INGRESOS_OPERACIONALES",
        ),
        (
            r"otros ingresos|otras rentas|ingresos (no operacionales|no operativos|financieros"
            r"|extraordinarios)",
            "OTROS_INGRESOS",
            "OTROS_INGRESOS",
        ),
        (
            r"costos?|costos? (de ventas?|de produccion|de los? servicios?)"
            r"( y produccion)?|costos? operacionales",
            "COSTOS",
            "COSTO_VENTAS",
        ),
        (r"gastos|egresos|gastos (operacionales|operativos|de operacion)", "GASTOS", None),
        (
            r"gastos (de |por )?(ventas?|comercializacion|comerciales)",
            "GASTOS",
            "GASTOS_VENTAS",
        ),
        (
            r"gastos (de )?(administracion|administrativos?|generales)"
            r"|gastos generales y (de )?administra(cion|tivos)"
            r"|gastos (de )?administra(cion|tivos) y generales",
            "GASTOS",
            "GASTOS_ADMINISTRACION",
        ),
        (r"gastos (de )?(financieros?|financiamiento)", "GASTOS", "GASTOS_FINANCIEROS"),
        (
            r"otros (gastos|egresos)( operacionales| no operacionales)?"
            r"|gastos no (operacionales|operativos)",
            "GASTOS",
            "OTROS_GASTOS_OPERACIONALES",
        ),
    )
)

_TOTAL = re.compile(
    r"^(total|totales|subtotal|sub total|suma|sumas|suman|diferencia|comprobacion)\b"
)
_SUBTOTAL_RESULTADOS = re.compile(
    r"^(\( ?\) ?)?(utilidad|ganancia|perdida|resultado|margen|excedente)\b"
)
_RESTA = re.compile(
    r"depreciacion acumulada|amortizacion acumulada|deterioro acumulado"
    r"|(provision|estimacion|deterioro).*(incobrable|cobrar|cartera|inventario|deterioro)"
    r"|(devolucion|descuento|rebaja|bonificacion)(es|s)?\b.*\bventas?"
    r"|capital suscrito no pagado|acciones en tesoreria|^perdidas?\b|inventario final"
)

_ACTIVO = {"ACTIVO", "ACTIVO_CORRIENTE", "ACTIVO_NO_CORRIENTE"}
_PASIVO = {"PASIVO", "PASIVO_CORRIENTE", "PASIVO_NO_CORRIENTE"}
_RESULTADOS = {"INGRESOS", "OTROS_INGRESOS", "COSTOS", "GASTOS", "RESULTADOS"}


def seccion_de(nombre: str) -> tuple[str, str | None] | None:
    for patron, seccion, concepto in _SECCIONES:
        if patron.match(nombre):
            return seccion, concepto
    return None


def es_total(nombre: str) -> bool:
    return bool(_TOTAL.match(nombre))


def es_resultado_calculado(nombre: str, seccion: str | None) -> bool:
    """Gross, operating or net profit lines of the income statement."""
    return seccion in _RESULTADOS and bool(_SUBTOTAL_RESULTADOS.match(nombre))


def resta(codigo: str, nombre: str, original: str) -> bool:
    return (
        original.lstrip().startswith(("(-)", "( - )", "(–)", "-)"))
        or codigo.startswith(CODIGOS_QUE_RESTAN)
        or bool(_RESTA.search(nombre))
    )


def concepto_por_codigo(codigo: str) -> str | None:
    for largo in range(len(codigo), 1, -1):
        concepto = CODIGOS.get(codigo[:largo])
        if concepto:
            return concepto
    return None


def _es(patron: str, nombre: str) -> bool:
    return re.search(patron, nombre) is not None


def concepto_por_nombre(nombre: str, seccion: str | None) -> str | None:
    """Concept for an account name; the section decides between short and long term."""
    if nombre in _ETIQUETAS and not (
        nombre == "cuentas por pagar" and seccion == "PASIVO_NO_CORRIENTE"
    ):
        return _ETIQUETAS[nombre]
    if _es(r"trabajador", nombre) and _es(r"15|participacion|utilidades", nombre):
        if seccion in _PASIVO or _es(r"por pagar", nombre):
            return "OTROS_PASIVOS_CORRIENTES"
        return "IMPUESTO_RENTA"
    if seccion in _RESULTADOS:
        return _de_resultados(nombre, seccion)
    if seccion == "PATRIMONIO":
        return _de_patrimonio(nombre)
    if seccion in _PASIVO:
        return _de_pasivo(nombre, seccion)
    if seccion in _ACTIVO:
        return _de_activo(nombre, seccion)
    return _sin_seccion(nombre)


def _de_resultados(nombre: str, seccion: str) -> str | None:
    if _es(r"impuesto (a la renta|a las ganancias|diferido|causado)|^impuesto renta", nombre):
        return "IMPUESTO_RENTA"
    if encabezado := seccion_de(nombre):
        return encabezado[1]
    if seccion not in {"COSTOS", "GASTOS"}:
        if _es(r"(ingresos?|intereses|rendimientos?).*(financier|ganad|bancari)", nombre):
            return "OTROS_INGRESOS"
        if _es(r"^(ventas?|ingresos?|servicios|prestacion|honorarios)\b|ventas?$", nombre):
            return "INGRESOS_OPERACIONALES"
    if _es(r"^costos?\b.*(venta|mercaderia|produccion|servicio|vendid)", nombre):
        return "COSTO_VENTAS"
    if _es(r"^(gastos?|egresos?)\b.*administra", nombre):
        return None if _es(r"venta", nombre) else "GASTOS_ADMINISTRACION"
    if _es(r"^gastos?\b.*(venta|comercial)", nombre):
        return "GASTOS_VENTAS"
    if _es(r"financier|intereses?|comision(es)? bancaria|sobregiro", nombre):
        return "GASTOS_FINANCIEROS"
    return None


def _de_patrimonio(nombre: str) -> str | None:
    if _es(r"capital|aportes?|prima|acciones", nombre) and not _es(r"reserva", nombre):
        return "CAPITAL_SOCIAL"
    if _es(
        r"reserva|resultado|utilidad|ganancia|perdida|superavit|deficit|adopcion|excedente", nombre
    ):
        return "RESULTADOS_ACUMULADOS"
    return None


def _de_pasivo(nombre: str, seccion: str) -> str | None:
    largo = seccion == "PASIVO_NO_CORRIENTE" or (
        seccion == "PASIVO" and _es(r"largo plazo|no corriente", nombre)
    )
    corto = seccion == "PASIVO_CORRIENTE" or _es(r"corto plazo|porcion corriente", nombre)
    if _es(
        r"prestamo|obligacion(es)? (bancaria|financiera|con instituciones|con bancos|emitida)"
        r"|credito bancario|sobregiro|tarjeta|hipoteca|arrendamiento financiero",
        nombre,
    ):
        if _es(r"socio|accionista|relacionad", nombre):
            return "OTROS_PASIVOS_NO_CORRIENTES" if largo else "OTROS_PASIVOS_CORRIENTES"
        if largo:
            return "DEUDA_LARGO_PLAZO"
        return "DEUDA_CORTO_PLAZO" if corto or _es(r"sobregiro|tarjeta", nombre) else None
    if _es(r"proveedor", nombre) or (
        _es(r"(cuentas?|documentos?|facturas?).*por pagar", nombre)
        and not _es(
            r"iess|sri|fiscal|impuesto|empleado|sueldo|socio|accionista|relacionad|divers|otras",
            nombre,
        )
    ):
        return "OTROS_PASIVOS_NO_CORRIENTES" if largo else "CUENTAS_PAGAR"
    if _es(
        r"iess|sri|impuesto|iva|retencion|sueldo|salario|beneficio|decimo|vacacion|provision"
        r"|anticipo|diferid|dividendo|jubilacion|desahucio|por pagar|obligacion|otros pasivos"
        r"|fondos? de reserva|acreedor|empleado",
        nombre,
    ):
        return "OTROS_PASIVOS_NO_CORRIENTES" if largo else "OTROS_PASIVOS_CORRIENTES"
    return None


def _de_activo(nombre: str, seccion: str) -> str | None:
    if seccion == "ACTIVO_NO_CORRIENTE":
        if _es(
            r"intangible|software|licencia|marca|patente|amortizacion|inversion|biologic|diferid"
            r"|por cobrar|garantia|otros activos",
            nombre,
        ):
            return "OTROS_ACTIVOS_NO_CORRIENTES"
        return "ACTIVO_FIJO_NETO" if _es_activo_fijo(nombre) else None
    if _es(r"^anticipo|anticipad|anticipos? (a|de) (proveedor|empleado|impuesto)", nombre):
        return "OTROS_ACTIVOS_CORRIENTES"
    if _es(r"\bcajas?\b|\bbancos?\b|efectivo|fondo rotativo|cuenta (corriente|de ahorros)", nombre):
        return "EFECTIVO"
    if _es(r"por cobrar|clientes|deudores|incobrable|cartera", nombre):
        return "CUENTAS_COBRAR"
    if _es(r"inventario|mercaderia|materia prima|existencia|producto(s)? terminado", nombre):
        return "INVENTARIOS"
    if _es(
        r"credito tributario|\biva\b|retencion|prepagad|impuesto|inversion|garantia|otros activos",
        nombre,
    ):
        return "OTROS_ACTIVOS_CORRIENTES"
    if seccion == "ACTIVO" and _es_activo_fijo(nombre):
        return "ACTIVO_FIJO_NETO"
    return None


def _es_activo_fijo(nombre: str) -> bool:
    return _es(
        r"terreno|edificio|mueble|enseres|maquinaria|vehiculo|equipo|instalacion|planta"
        r"|activo fijo|construccion|depreciacion acumulada|herramienta|deterioro",
        nombre,
    )


def _sin_seccion(nombre: str) -> str | None:
    """Without a heading only names that can mean one thing are accepted."""
    if _es(r"por cobrar|clientes", nombre) and not _es(r"anticipo|largo plazo", nombre):
        return "CUENTAS_COBRAR"
    if _es(r"^(caja|bancos?|efectivo)\b", nombre):
        return "EFECTIVO"
    if _es(r"depreciacion acumulada|propiedad(es)? planta", nombre):
        return "ACTIVO_FIJO_NETO"
    if _es(r"^proveedores", nombre):
        return "CUENTAS_PAGAR"
    if _es(r"^capital (social|suscrito|pagado)", nombre):
        return "CAPITAL_SOCIAL"
    if _es(r"^(reserva legal|resultados? acumulado|utilidades? (acumulada|retenida))", nombre):
        return "RESULTADOS_ACUMULADOS"
    return None


_SUGERENCIA_POR_SECCION = {
    "ACTIVO": "OTROS_ACTIVOS_CORRIENTES",
    "ACTIVO_CORRIENTE": "OTROS_ACTIVOS_CORRIENTES",
    "ACTIVO_NO_CORRIENTE": "OTROS_ACTIVOS_NO_CORRIENTES",
    "PASIVO": "OTROS_PASIVOS_CORRIENTES",
    "PASIVO_CORRIENTE": "OTROS_PASIVOS_CORRIENTES",
    "PASIVO_NO_CORRIENTE": "OTROS_PASIVOS_NO_CORRIENTES",
    "PATRIMONIO": "RESULTADOS_ACUMULADOS",
    "INGRESOS": "INGRESOS_OPERACIONALES",
    "OTROS_INGRESOS": "OTROS_INGRESOS",
    "COSTOS": "COSTO_VENTAS",
    "GASTOS": "GASTOS_ADMINISTRACION",
}


def sugerencia(seccion: str | None) -> str | None:
    return _SUGERENCIA_POR_SECCION.get(seccion or "")
