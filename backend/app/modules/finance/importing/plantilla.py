"""Downloadable workbook with one column per month and the names used across SAFE."""

import io
from datetime import date

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from app.core.periods import sumar_meses
from app.modules.finance.importing.analisis import MAX_MESES
from app.modules.finance.importing.catalogo import NOMBRES_SAFE

_REFERENCIAS = {
    "EFECTIVO": "10101",
    "CUENTAS_COBRAR": "1010205 a 1010209",
    "INVENTARIOS": "10103",
    "OTROS_ACTIVOS_CORRIENTES": "1010201 a 1010204 y 10104 a 10108",
    "ACTIVO_FIJO_NETO": "10201",
    "OTROS_ACTIVOS_NO_CORRIENTES": "10202 a 10207",
    "CUENTAS_PAGAR": "20103",
    "DEUDA_CORTO_PLAZO": "20102, 20104 y 20106",
    "OTROS_PASIVOS_CORRIENTES": "20101, 20105 y 20107 a 20113",
    "DEUDA_LARGO_PLAZO": "20201, 20203 y 20205",
    "OTROS_PASIVOS_NO_CORRIENTES": "20202, 20204 y 20206 a 20210",
    "CAPITAL_SOCIAL": "301, 302 y 303",
    "RESULTADOS_ACUMULADOS": "304, 305, 306 y 307",
    "INGRESOS_OPERACIONALES": "41",
    "OTROS_INGRESOS": "43",
    "COSTO_VENTAS": "51",
    "GASTOS_VENTAS": "5201",
    "GASTOS_ADMINISTRACION": "5202",
    "GASTOS_FINANCIEROS": "5203",
    "OTROS_GASTOS_OPERACIONALES": "5204",
    "IMPUESTO_RENTA": "61, 63, 65 y 66",
}
_ACTIVO = (
    ("Activo corriente", ("EFECTIVO", "CUENTAS_COBRAR", "INVENTARIOS", "OTROS_ACTIVOS_CORRIENTES")),
    ("Activo no corriente", ("ACTIVO_FIJO_NETO", "OTROS_ACTIVOS_NO_CORRIENTES")),
)
_PASIVO = (
    ("Pasivo corriente", ("CUENTAS_PAGAR", "DEUDA_CORTO_PLAZO", "OTROS_PASIVOS_CORRIENTES")),
    ("Pasivo no corriente", ("DEUDA_LARGO_PLAZO", "OTROS_PASIVOS_NO_CORRIENTES")),
    ("Patrimonio", ("CAPITAL_SOCIAL", "RESULTADOS_ACUMULADOS")),
)
_INGRESOS = ("INGRESOS_OPERACIONALES", "OTROS_INGRESOS")
_EGRESOS = (
    "COSTO_VENTAS",
    "GASTOS_ADMINISTRACION",
    "GASTOS_VENTAS",
    "OTROS_GASTOS_OPERACIONALES",
    "GASTOS_FINANCIEROS",
    "IMPUESTO_RENTA",
)
_INSTRUCCIONES = (
    "Cómo llenar esta plantilla",
    "1. Escribe los valores de cada mes en su columna. Puedes llenar solo los meses que necesites.",
    "2. En «Balance» va el saldo al último día del mes.",
    "3. En «Resultados» va lo ocurrido en el mes. Si tus datos se acumulan desde enero, indícalo "
    "al subir el archivo.",
    "4. Si un rubro no aplica, escribe 0. Una celda vacía se te mostrará como pendiente.",
    "5. El activo fijo va después de restar la depreciación, y las cuentas por cobrar después de "
    "restar las provisiones.",
    "6. En «Resultados acumulados» suma las reservas, los resultados de años anteriores y el "
    "resultado de este año.",
    "7. En «Impuesto a la renta» suma también el 15 % de participación de trabajadores.",
    "8. No cambies los nombres de las cuentas ni de los meses.",
    "Los códigos de referencia son los del plan de cuentas de la Superintendencia de Compañías.",
)
_TITULO = Font(bold=True, size=14, color="1F4E79")
_BLANCO = Font(bold=True, color="FFFFFF")
_NEGRITA = Font(bold=True)
_AZUL = PatternFill("solid", fgColor="1F4E79")
_GRIS = PatternFill("solid", fgColor="EEF2F6")
_FORMATO = "#,##0.00"


def _hoja(libro: openpyxl.Workbook, nombre: str, titulo: str, ultimo: date) -> Worksheet:
    hoja: Worksheet = libro.create_sheet(nombre)
    hoja["A1"] = titulo
    hoja["A1"].font = _TITULO
    hoja.append([])
    meses = [sumar_meses(ultimo, i - MAX_MESES + 1) for i in range(MAX_MESES)]
    hoja.append(["Cuenta", "Código de referencia", *meses])
    for celda in hoja[3]:
        celda.font, celda.fill = _BLANCO, _AZUL
        celda.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        if celda.column is not None and celda.column > 2:
            celda.number_format = "mmm-yyyy"
    hoja.column_dimensions["A"].width = 34
    hoja.column_dimensions["B"].width = 34
    for columna in range(3, MAX_MESES + 3):
        hoja.column_dimensions[get_column_letter(columna)].width = 14
    hoja.freeze_panes = "C4"
    return hoja


def _rubro(hoja: Worksheet, codigo: str) -> int:
    hoja.append([NOMBRES_SAFE[codigo], _REFERENCIAS[codigo]])
    for columna in range(3, MAX_MESES + 3):
        hoja.cell(hoja.max_row, columna).number_format = _FORMATO
    return hoja.max_row


def _titulo(hoja: Worksheet, texto: str) -> None:
    hoja.append([texto])
    hoja.cell(hoja.max_row, 1).font = _NEGRITA


def _formula(hoja: Worksheet, texto: str, suma: list[int], resta: list[int]) -> int:
    hoja.append([texto])
    fila = hoja.max_row
    hoja.cell(fila, 1).font = _NEGRITA
    for columna in range(3, MAX_MESES + 3):
        letra = get_column_letter(columna)
        partes = "+".join(f"{letra}{n}" for n in suma) + "".join(f"-{letra}{n}" for n in resta)
        celda = hoja.cell(fila, columna, f"={partes}")
        celda.number_format, celda.font, celda.fill = _FORMATO, _NEGRITA, _GRIS
    return fila


def crear_plantilla(ultimo_mes: date) -> bytes:
    """Workbook whose last column is the most recent month that can be closed."""
    libro = openpyxl.Workbook()
    guia: Worksheet = libro.active  # type: ignore[assignment]
    guia.title = "Instrucciones"
    for linea in _INSTRUCCIONES:
        guia.append([linea])
    guia["A1"].font = _TITULO
    guia.column_dimensions["A"].width = 110

    balance = _hoja(libro, "Balance", "Balance general", ultimo_mes)
    totales = []
    for grupos, total in ((_ACTIVO, "Total activo"), (_PASIVO, "Total pasivo y patrimonio")):
        filas = []
        for titulo, codigos in grupos:
            _titulo(balance, titulo)
            filas += [_rubro(balance, codigo) for codigo in codigos]
        totales.append(_formula(balance, total, filas, []))
    _formula(balance, "Diferencia (debe ser 0)", totales[:1], totales[1:])

    resultados = _hoja(libro, "Resultados", "Estado de pérdidas y ganancias", ultimo_mes)
    ingresos = [_rubro(resultados, codigo) for codigo in _INGRESOS]
    egresos = [_rubro(resultados, codigo) for codigo in _EGRESOS]
    _formula(resultados, "Utilidad neta", ingresos, egresos)

    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()
