"""Turn an uploaded workbook or delimited file into plain rows.

Only values are read: formulas, macros, links and styles are never evaluated. Every file is
bounded in size, sheets, rows and columns before and while it is decoded.
"""

import csv
import io
import re
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from xml.parsers import expat  # nosec B405 - bounded below and entities are rejected

import openpyxl

MAX_BYTES = 2 * 1024 * 1024
MAX_UNCOMPRESSED = 20 * 1024 * 1024
MAX_ELEMENTS = 1_000_000
MAX_ROW_CELLS = 2_000
MAX_ENTRIES = 600
MAX_SHEETS = 10
MAX_ROWS = 5_000
MAX_COLUMNS = 60
_OLE = b"\xd0\xcf\x11\xe0"
_OFFICIAL_LINE = re.compile(r"^\d{1,12}[ \t]+-?\d+(?:\.\d+)?$")

type Celda = str | Decimal | date | None


class ArchivoInvalidoError(ValueError):
    """The file cannot be used; the message is safe to show to the person."""


@dataclass
class Hoja:
    archivo: str
    nombre: str
    filas: list[list[Celda]]
    # Official plain format: code, space and amount with a dot as decimal separator.
    oficial: bool = False
    # Zero-based (row, column) of formulas saved without a result.
    sin_resultado: set[tuple[int, int]] = field(default_factory=set)


def leer_archivo(nombre: str, contenido: bytes) -> list[Hoja]:
    if not contenido:
        raise ArchivoInvalidoError("El archivo está vacío.")
    if len(contenido) > MAX_BYTES:
        raise ArchivoInvalidoError("El archivo supera los 2 MB permitidos.")
    extension = nombre.rsplit(".", 1)[-1].lower() if "." in nombre else ""
    if contenido.startswith(_OLE):
        raise ArchivoInvalidoError(
            "El archivo tiene clave o es un Excel antiguo (.xls). Ábrelo en Excel, quita la "
            "clave y guárdalo como «Libro de Excel (.xlsx)»."
        )
    if extension == "xlsx":
        return _leer_xlsx(nombre, contenido)
    if extension in {"csv", "txt"}:
        return [_leer_texto(nombre, contenido)]
    raise ArchivoInvalidoError("Usa un archivo de Excel (.xlsx), CSV o TXT.")


def _demasiado_grande() -> ArchivoInvalidoError:
    return ArchivoInvalidoError("El archivo de Excel es demasiado grande para leerlo.")


def _acotar_xml(paquete: zipfile.ZipFile, entrada: zipfile.ZipInfo) -> None:
    """Stream one part without building it and stop before openpyxl could exhaust memory."""
    elementos = celdas = 0

    def abrir(etiqueta: str, _atributos: object) -> None:
        nonlocal elementos, celdas
        elementos += 1
        nombre = etiqueta.rpartition(":")[2]
        celdas = 0 if nombre == "row" else celdas + (nombre == "c")
        if elementos > MAX_ELEMENTS or celdas > MAX_ROW_CELLS:
            raise _demasiado_grande()

    def entidad(*_: object) -> None:
        raise ArchivoInvalidoError("El archivo de Excel contiene elementos no permitidos.")

    lector = expat.ParserCreate()
    lector.StartElementHandler = abrir
    lector.EntityDeclHandler = entidad
    with paquete.open(entrada) as parte:
        while bloque := parte.read(64 * 1024):
            lector.Parse(bloque, False)
    lector.Parse(b"", True)


def _leer_xlsx(nombre: str, contenido: bytes) -> list[Hoja]:
    danado = ArchivoInvalidoError(
        "No pudimos leer el archivo de Excel. Ábrelo, guárdalo de nuevo como .xlsx e "
        "inténtalo otra vez."
    )
    try:
        with zipfile.ZipFile(io.BytesIO(contenido)) as paquete:
            entradas = paquete.infolist()
            if "xl/workbook.xml" not in paquete.namelist():
                raise danado
            if (
                len(entradas) > MAX_ENTRIES
                or sum(entrada.file_size for entrada in entradas) > MAX_UNCOMPRESSED
            ):
                raise _demasiado_grande()
            for entrada in entradas:
                if entrada.filename.endswith((".xml", ".rels")):
                    _acotar_xml(paquete, entrada)
        valores = openpyxl.load_workbook(
            io.BytesIO(contenido), read_only=True, data_only=True, keep_links=False
        )
        formulas = openpyxl.load_workbook(
            io.BytesIO(contenido), read_only=True, data_only=False, keep_links=False
        )
        try:
            visibles = [hoja for hoja in valores.worksheets if hoja.sheet_state == "visible"]
            if len(visibles) > MAX_SHEETS:
                raise ArchivoInvalidoError(f"El archivo tiene más de {MAX_SHEETS} hojas.")
            hojas = []
            for hoja in visibles:
                filas = _filas(hoja)
                originales = _filas(formulas[hoja.title])
                hojas.append(
                    Hoja(
                        nombre,
                        hoja.title,
                        filas,
                        sin_resultado={
                            (f, c)
                            for f, fila in enumerate(originales)
                            for c, celda in enumerate(fila)
                            if isinstance(celda, str)
                            and celda.startswith("=")
                            and (f >= len(filas) or c >= len(filas[f]) or filas[f][c] is None)
                        },
                    )
                )
            return hojas
        finally:
            valores.close()
            formulas.close()
    except ArchivoInvalidoError:
        raise
    except Exception as exc:  # openpyxl raises many unrelated types on damaged packages
        raise danado from exc


def _filas(hoja: Any) -> list[list[Celda]]:
    # Some accounting programs declare a wrong size and openpyxl would read a single cell.
    hoja.reset_dimensions()
    filas: list[list[Celda]] = []
    for fila in hoja.iter_rows(max_row=MAX_ROWS + 1, max_col=MAX_COLUMNS, values_only=True):
        if len(filas) >= MAX_ROWS:
            raise ArchivoInvalidoError(f"Una hoja supera las {MAX_ROWS:,} filas.".replace(",", "."))
        filas.append([_celda(valor) for valor in fila[:MAX_COLUMNS]])
    return filas


def _celda(valor: object) -> Celda:
    if valor is None or isinstance(valor, bool):
        return None
    if isinstance(valor, datetime):
        return valor.date()
    if isinstance(valor, date):
        return valor
    if isinstance(valor, (int, float)):
        numero = Decimal(str(valor))
        return numero if numero.is_finite() else None
    texto = str(valor).replace("\xa0", " ").strip()
    return texto[:300] or None


def _leer_texto(nombre: str, contenido: bytes) -> Hoja:
    if contenido.startswith((b"\xff\xfe", b"\xfe\xff")):
        codificacion = "utf-16"
    else:
        codificacion = "utf-8-sig"
        if b"\x00" in contenido:
            raise ArchivoInvalidoError("El archivo no es un CSV o TXT válido.")
    try:
        texto = contenido.decode(codificacion)
    except UnicodeDecodeError:
        # Excel in Spanish saves plain CSV in the Windows code page.
        texto = contenido.decode("cp1252", errors="replace")
    if contenido[:4] in {b"PK\x03\x04", b"%PDF"}:
        raise ArchivoInvalidoError("El contenido del archivo no corresponde a su extensión.")
    lineas = [linea for linea in texto.splitlines() if linea.strip()]
    if len(lineas) > MAX_ROWS:
        raise ArchivoInvalidoError(f"El archivo supera las {MAX_ROWS:,} filas.".replace(",", "."))
    if lineas and all(_OFFICIAL_LINE.match(linea.strip()) for linea in lineas):
        return Hoja(nombre, nombre, [list(linea.split()) for linea in lineas], oficial=True)
    separador = next(
        (s for s in (";", "\t", "|", ",") if sum(s in x for x in lineas) * 2 >= len(lineas)), ";"
    )
    try:
        filas = [
            [_celda(valor) for valor in fila[:MAX_COLUMNS]]
            for fila in csv.reader(io.StringIO("\n".join(lineas)), delimiter=separador)
        ]
    except csv.Error as exc:
        raise ArchivoInvalidoError("El archivo no es un CSV válido.") from exc
    return Hoja(nombre, nombre, filas)
