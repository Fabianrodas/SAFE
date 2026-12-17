"""Recognise accounts, months and signs in the rows of a balance or income statement.

The analysis is pure: it receives rows plus the answers already given by the person and
returns amounts, pending accounts and questions. It never fills a gap by guessing.
"""

import re
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Literal

from app.core.periods import sumar_meses
from app.modules.finance.importing import catalogo
from app.modules.finance.importing.catalogo import OMITIR, normalizar
from app.modules.finance.importing.lectura import Celda, Hoja

MAX_MESES = 24
TOLERANCIA = Decimal("1.00")
_CERO = Decimal(0)
_CENTAVO = Decimal("0.01")
_ALTURA_CABECERA = 40
_HIJAS_MAXIMAS = 60

_LETRA = re.compile(r"[^\W\d_]")
_CODIGO = re.compile(r"^\d{1,14}$|^\d{1,6}(?:[.\-]\d{1,6})+[.\-]?$|^\d{1,6}\.$")
_CODIGO_Y_NOMBRE = re.compile(r"^(\d[\d.\-]{0,20})\s*[-–:]?\s+(\D.*)$")
_NUMERO = re.compile(r"^\(?-?\(?\d[\d., ]*\)?-?$")
_MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre"
_ABREVIADOS = {nombre[:3]: i for i, nombre in enumerate(_MESES.split(), 1)} | {"set": 9}
_MES_TEXTO = re.compile(
    r"\b(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?"
    r"|ago(?:sto)?|sep(?:t|tiembre)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)"
    r"\b(?: (?:de|del))? ?(20\d{2}|\d{2})\b"
)
_FECHA_TEXTO = re.compile(r"\b(?:(\d{1,2})[ /\-](\d{1,2})[ /\-])(20\d{2})\b")
_FECHA_ISO = re.compile(r"\b(20\d{2})[ /\-](\d{1,2})(?:[ /\-]\d{1,2})?\b")
_MES_ANIO = re.compile(r"\b(\d{1,2})[ /\-](20\d{2})\b")
_TITULOS_COLUMNA = {
    "cuenta",
    "cuentas",
    "codigo",
    "cod",
    "descripcion",
    "detalle",
    "nombre",
    "nombre cuenta",
    "nombre de la cuenta",
    "nombre de cuenta",
    "concepto",
    "rubro",
    "cuenta contable",
    "codigo cuenta",
    "codigo de cuenta",
    "codigo oficial",
    "referencia",
}
_COLUMNAS_PREFERIDAS = ("saldo final", "saldo actual", "acumulado", "total", "saldo", "valor")

type Origen = Literal["MEMORIA", "CODIGO", "NOMBRE", "SECCION"]


@dataclass(frozen=True)
class Opciones:
    acumulado: bool = False
    periodo: date | None = None
    decimal: Literal[".", ","] | None = None
    asignaciones: Mapping[str, str] = field(default_factory=dict)
    sin_inventarios: bool = False
    # Confirmed monthly results already in SAFE, used to undo accumulated statements.
    confirmados: Mapping[date, Mapping[str, Decimal]] = field(default_factory=dict)


@dataclass
class Fila:
    codigo: str
    partes: tuple[str, ...]
    original: str
    nombre: str
    valores: dict[date, Decimal]
    seccion: str | None = None
    heredado: str | None = None
    concepto: str | None = None
    origen: Origen | None = None
    total: bool = False
    resta: bool = False

    @property
    def clave(self) -> str:
        return f"{self.codigo or self.seccion or ''}|{self.nombre}"[:240]


@dataclass
class Mes:
    periodo: date
    valores: dict[str, Decimal]
    utilidad_archivo: Decimal | None = None
    utilidad_leida: Decimal | None = None
    meses_previos_faltantes: list[date] = field(default_factory=list)


@dataclass
class Analisis:
    cuentas: list[Fila] = field(default_factory=list)
    meses: list[Mes] = field(default_factory=list)
    advertencias: list[str] = field(default_factory=list)
    preguntas: set[str] = field(default_factory=set)
    tiene_balance: bool = False
    tiene_resultados: bool = False
    parece_acumulado: bool = False


# --- Amounts and dates -------------------------------------------------------------------


def _limpio(texto: str) -> str:
    return re.sub(r"(?i)us\$|usd|\$", "", texto).replace(" ", "").replace("−", "-")


def _parece_numero(texto: str) -> bool:
    limpio = _limpio(texto)
    return limpio in {"-", "--", "–"} or bool(_NUMERO.match(limpio))


def _indicio_decimal(texto: str) -> str | None:
    """Decimal separator proved by this text, "?" if it could be either, None if it has none."""
    cuerpo = _limpio(texto).strip("()-")
    puntos, comas = cuerpo.count("."), cuerpo.count(",")
    if puntos and comas:
        return "." if cuerpo.rfind(".") > cuerpo.rfind(",") else ","
    if not puntos and not comas:
        return None
    separador = "." if puntos else ","
    if puntos + comas > 1:
        return "," if separador == "." else "."
    entero, fraccion = cuerpo.split(separador)
    if len(fraccion) != 3 or len(entero) > 3 or entero in {"", "0"}:
        return separador
    return "?"


def a_numero(valor: Celda, decimal: str) -> Decimal | None:
    if isinstance(valor, Decimal):
        return valor
    if not isinstance(valor, str) or not _parece_numero(valor):
        return None
    limpio = _limpio(valor)
    if limpio in {"-", "--", "–"}:
        return _CERO
    negativo = limpio.startswith(("-", "(")) or limpio.endswith("-")
    cuerpo = limpio.strip("()-").replace("," if decimal == "." else ".", "").replace(",", ".")
    try:
        numero = Decimal(cuerpo)
    except InvalidOperation:
        return None
    return -numero if negativo else numero


def a_periodo(valor: Celda) -> date | None:
    """Month named by a heading such as "nov-2026", "30/11/2026" or a real date."""
    if isinstance(valor, date):
        return valor.replace(day=1)
    if not isinstance(valor, str):
        return None
    texto = normalizar(valor)
    encontrados: list[tuple[int, int, int]] = []
    for m in _MES_TEXTO.finditer(texto):
        anio = int(m[2]) if len(m[2]) == 4 else 2000 + int(m[2])
        encontrados.append((m.start(), anio, _ABREVIADOS[m[1][:3]]))
    if not encontrados:
        for m in _FECHA_TEXTO.finditer(texto):
            encontrados.append((m.start(), int(m[3]), int(m[2])))
    if not encontrados:
        for m in _FECHA_ISO.finditer(texto):
            encontrados.append((m.start(), int(m[1]), int(m[2])))
    if not encontrados:
        for m in _MES_ANIO.finditer(texto):
            encontrados.append((m.start(), int(m[2]), int(m[1])))
    validos = [(anio, mes) for _, anio, mes in sorted(encontrados) if 1 <= mes <= 12]
    return date(*validos[-1], 1) if validos else None


# --- Rows --------------------------------------------------------------------------------


@dataclass
class _Cruda:
    codigo: str
    nombre: str
    numeros: dict[int, Celda]
    fila: int


def _es_codigo(valor: Celda) -> bool:
    if isinstance(valor, Decimal):
        return valor == valor.to_integral_value() and valor > 0
    return isinstance(valor, str) and bool(_CODIGO.match(valor))


def _texto_codigo(valor: Celda) -> str:
    return str(int(valor)) if isinstance(valor, Decimal) else str(valor or "").strip(".- ")


def _columna_codigo(filas: list[list[Celda]]) -> int | None:
    for fila in filas[:_ALTURA_CABECERA]:
        for columna, celda in enumerate(fila):
            if isinstance(celda, str) and normalizar(celda).startswith(("codigo", "cod ", "cta")):
                return columna
            if isinstance(celda, str) and normalizar(celda) == "cod":
                return columna
    return None


def _separar(hoja: Hoja) -> tuple[list[_Cruda], int]:
    """Split each row in code, name and amounts; also return where the data starts."""
    columna_codigo = _columna_codigo(hoja.filas)
    crudas: list[_Cruda] = []
    inicio = len(hoja.filas)
    for indice, fila in enumerate(hoja.filas):
        columna_nombre = next(
            (
                c
                for c, celda in enumerate(fila)
                if isinstance(celda, str)
                and _LETRA.search(celda)
                and c != columna_codigo
                and not _parece_numero(celda)
            ),
            None,
        )
        codigo, nombre = "", ""
        if columna_nombre is not None:
            nombre = str(fila[columna_nombre])
            combinado = _CODIGO_Y_NOMBRE.match(nombre)
            if combinado and _es_codigo(combinado[1].strip(".- ")):
                codigo, nombre = combinado[1].strip(".- "), combinado[2]
            previas = [c for c in range(columna_nombre) if fila[c] is not None]
            if columna_codigo is not None and columna_codigo < len(fila):
                previas = [columna_codigo]
            for c in previas:
                if _es_codigo(fila[c]):
                    codigo = _texto_codigo(fila[c])
            desde = columna_nombre + 1
        else:
            ocupadas = [c for c, celda in enumerate(fila) if celda is not None]
            if len(ocupadas) < 2 or not _es_codigo(fila[ocupadas[0]]):
                continue
            codigo, desde = _texto_codigo(fila[ocupadas[0]]), ocupadas[0] + 1
        numeros = {
            c: fila[c]
            for c in range(desde, len(fila))
            if c != columna_codigo
            and (
                isinstance(fila[c], Decimal)
                or (isinstance(fila[c], str) and _parece_numero(str(fila[c])))
            )
        }
        if normalizar(nombre) in _TITULOS_COLUMNA:
            continue
        if numeros and inicio == len(hoja.filas):
            inicio = indice
        crudas.append(_Cruda(codigo, nombre.strip(), numeros, indice))
    return crudas, inicio


def _meses_por_columna(hoja: Hoja, inicio: int, columnas: Iterable[int]) -> dict[int, date]:
    meses: dict[int, date] = {}
    for columna in sorted(columnas):
        for fila in reversed(hoja.filas[:inicio]):
            periodo = a_periodo(fila[columna]) if columna < len(fila) else None
            if periodo is not None:
                if periodo not in meses.values():
                    meses[columna] = periodo
                break
    return meses


def _titulo(hoja: Hoja, inicio: int) -> tuple[date | None, bool]:
    """Month in the heading of the sheet, and whether it describes a range from January."""
    for fila in hoja.filas[: min(inicio, _ALTURA_CABECERA)]:
        for celda in fila:
            if isinstance(celda, str) and (periodo := a_periodo(celda)):
                texto = normalizar(celda)
                desde_enero = bool(
                    re.search(r"\b(1|01|1ro|primero)( de)? (enero|ene|01|1)\b.*\bal\b", texto)
                )
                return periodo, desde_enero and periodo.month > 1
    return None, False


def _columna_unica(hoja: Hoja, crudas: list[_Cruda], inicio: int) -> tuple[int | None, str | None]:
    """Column to read when no month is named; None means each row has a single amount."""
    if all(len(cruda.numeros) <= 1 for cruda in crudas):
        return None, None
    conteo: dict[int, int] = defaultdict(int)
    for cruda in crudas:
        for columna in cruda.numeros:
            conteo[columna] += 1
    titulos = {
        columna: " ".join(
            normalizar(str(fila[columna]))
            for fila in hoja.filas[:inicio]
            if columna < len(fila) and isinstance(fila[columna], str)
        )
        for columna in conteo
    }
    for preferida in _COLUMNAS_PREFERIDAS:
        for columna, titulo in sorted(titulos.items(), reverse=True):
            if preferida in titulo:
                return columna, titulo
    columna = max(conteo, key=lambda c: (conteo[c], c))
    return columna, titulos[columna] or f"columna {columna + 1}"


# --- Classification ----------------------------------------------------------------------


def _es_ancestro(posible: tuple[str, ...], partes: tuple[str, ...]) -> bool:
    if len(posible) == 1 and len(partes) == 1:
        return len(posible[0]) < len(partes[0]) and partes[0].startswith(posible[0])
    return len(posible) < len(partes) and partes[: len(posible)] == posible


def _plan_oficial(filas: list[Fila], anclas: Mapping[str, str], minimo: int) -> bool:
    vistas = {
        codigo
        for fila in filas
        for codigo, patron in anclas.items()
        if fila.codigo == codigo and re.search(patron, fila.nombre)
    }
    return len(vistas) >= minimo


def _seccion_oficial(codigo: str) -> str | None:
    for prefijo, seccion in (
        ("101", "ACTIVO_CORRIENTE"),
        ("102", "ACTIVO_NO_CORRIENTE"),
        ("201", "PASIVO_CORRIENTE"),
        ("202", "PASIVO_NO_CORRIENTE"),
        ("1", "ACTIVO"),
        ("2", "PASIVO"),
        ("3", "PATRIMONIO"),
        ("43", "OTROS_INGRESOS"),
        ("4", "INGRESOS"),
        ("51", "COSTOS"),
        ("52", "GASTOS"),
    ):
        if codigo.startswith(prefijo):
            return seccion
    return "RESULTADOS" if codigo[:1] in "6789" else None


def _clasificar(filas: list[Fila], opciones: Opciones) -> None:
    oficial_balance = _plan_oficial(filas, catalogo.ANCLAS_BALANCE, 2)
    oficial_resultados = _plan_oficial(filas, catalogo.ANCLAS_RESULTADOS, 1)
    _marcar_secciones(filas, oficial_balance, oficial_resultados)
    ancestros: list[Fila] = []
    for fila in filas:
        padre: Fila | None = None
        if fila.codigo:
            while ancestros and not _es_ancestro(ancestros[-1].partes, fila.partes):
                ancestros.pop()
            padre = ancestros[-1] if ancestros else None
            if padre is not None:
                padre.total = True
                if padre.concepto and padre.origen != "MEMORIA":
                    fila.heredado = padre.concepto
                elif padre.heredado:
                    fila.heredado = padre.heredado
            ancestros.append(fila)
        oficial = not fila.nombre or (
            oficial_balance if fila.codigo[:1] in {"1", "2", "3"} else oficial_resultados
        )
        _resolver(fila, bool(fila.codigo) and oficial)
        asignado = opciones.asignaciones.get(fila.clave)
        if asignado and not fila.total:
            fila.concepto, fila.origen = asignado, "MEMORIA"


def _marcar_secciones(filas: list[Fila], balance: bool, resultados: bool) -> None:
    seccion: str | None = None
    heredado: str | None = None
    for fila in filas:
        oficial = not fila.nombre or (balance if fila.codigo[:1] in {"1", "2", "3"} else resultados)
        if fila.codigo and oficial:
            fila.seccion = _seccion_oficial(fila.codigo)
            continue
        if catalogo.es_total(fila.nombre):
            fila.seccion, fila.total, heredado = seccion, True, None
            continue
        if catalogo.es_resultado_calculado(fila.nombre, seccion):
            fila.seccion, fila.total = seccion, True
            seccion, heredado = "RESULTADOS", None
            continue
        encabezado = catalogo.seccion_de(fila.nombre)
        if encabezado and not (seccion == "PATRIMONIO" and fila.nombre == "patrimonio"):
            seccion = encabezado[0]
            # A heading with its own amount is an account unless its children add up to it.
            heredado = None if fila.valores or fila.codigo else encabezado[1]
            if encabezado[1] is None:
                fila.total = True
            fila.seccion = seccion
            continue
        fila.seccion, fila.heredado = seccion, heredado


def _resolver(fila: Fila, oficial: bool) -> None:
    if fila.total and not fila.codigo:
        return
    if oficial:
        if not catalogo.CODIGOS_INFORMATIVOS.match(fila.codigo):
            fila.concepto = catalogo.concepto_por_codigo(fila.codigo)
            fila.origen = "CODIGO" if fila.concepto else None
        else:
            fila.total = True
        return
    impuesto = catalogo.concepto_por_nombre(fila.nombre, "RESULTADOS") == "IMPUESTO_RENTA"
    if fila.heredado and fila.seccion in {"COSTOS", "GASTOS"} and not impuesto:
        fila.concepto, fila.origen = fila.heredado, "SECCION"
        return
    concepto = catalogo.concepto_por_nombre(fila.nombre, fila.seccion)
    if concepto:
        coincide = bool(fila.codigo) and catalogo.concepto_por_codigo(fila.codigo) == concepto
        fila.concepto, fila.origen = concepto, "CODIGO" if coincide else "NOMBRE"
    elif fila.heredado:
        fila.concepto, fila.origen = fila.heredado, "SECCION"


def _con_signo(fila: Fila) -> dict[date, Decimal]:
    return {m: -abs(v) if fila.resta else v for m, v in fila.valores.items()}


def _marcar_totales_sin_codigo(filas: list[Fila]) -> None:
    """A row without code is a total when the rows right below it add up to its amount."""
    for i, fila in enumerate(filas):
        if fila.codigo or fila.total or not any(fila.valores.values()):
            continue
        suma: dict[date, Decimal] = defaultdict(lambda: _CERO)
        for cantidad, hija in enumerate(filas[i + 1 : i + 1 + _HIJAS_MAXIMAS], 1):
            if hija.codigo or hija.total:
                break
            for mes, valor in _con_signo(hija).items():
                suma[mes] += valor
            iguales = all(
                abs(suma[mes] - valor) < _CENTAVO for mes, valor in _con_signo(fila).items()
            )
            if iguales and (cantidad > 1 or hija.concepto in {None, fila.concepto}):
                fila.total = True
                for descendiente in filas[i + 1 : i + 1 + cantidad]:
                    if descendiente.concepto is None or fila.seccion in {"COSTOS", "GASTOS"}:
                        descendiente.concepto = fila.concepto or descendiente.concepto
                        descendiente.origen = descendiente.origen or "SECCION"
                break


def _usar_padres_sin_detalle(filas: list[Fila]) -> None:
    """Use a parent amount only when none of its accounts carries one."""
    for i, fila in enumerate(filas):
        if not (fila.codigo and fila.total and fila.concepto and any(fila.valores.values())):
            continue
        hijas = []
        for hija in filas[i + 1 :]:
            if not hija.codigo or not _es_ancestro(fila.partes, hija.partes):
                break
            hijas.append(hija)
        if hijas and not any(any(hija.valores.values()) for hija in hijas):
            fila.total = False


def _usar_totales_unicos(filas: list[Fila]) -> None:
    """ "Total gastos administrativos" counts when the statement lists no detail for it."""
    presentes = {fila.concepto for fila in filas if not fila.total and fila.valores}
    for fila in filas:
        if fila.codigo or not fila.total or not any(fila.valores.values()):
            continue
        resto = re.sub(r"^(sub ?)?total(es)?( de)? ", "", fila.nombre)
        if resto == fila.nombre:
            continue
        encabezado = catalogo.seccion_de(resto)
        concepto = (
            encabezado[1] if encabezado else catalogo.concepto_por_nombre(resto, fila.seccion)
        )
        if concepto and concepto not in presentes:
            fila.total, fila.concepto, fila.origen = False, concepto, "NOMBRE"
            presentes.add(concepto)


def _grupo(fila: Fila) -> str | None:
    seccion = fila.seccion or ""
    if fila.concepto in catalogo.ACTIVOS or seccion.startswith("ACTIVO"):
        return "ACTIVO"
    if fila.concepto in catalogo.CONCEPTOS_BALANCE or seccion.startswith(("PASIVO", "PATRIMONIO")):
        return "PASIVO"
    if fila.concepto in catalogo.INGRESOS or seccion in {"INGRESOS", "OTROS_INGRESOS"}:
        return "INGRESOS"
    if fila.concepto in catalogo.CONCEPTOS_RESULTADOS or seccion in {"COSTOS", "GASTOS"}:
        return "GASTOS"
    return None


def _normalizar_signos(filas: list[Fila], analisis: Analisis) -> None:
    for grupo, nombre in (
        ("PASIVO", "el pasivo y el patrimonio"),
        ("INGRESOS", "los ingresos"),
        ("GASTOS", "los costos y gastos"),
    ):
        propias = [fila for fila in filas if _grupo(fila) == grupo]
        suma = sum(
            (v for f in propias if not f.total and not f.resta for v in f.valores.values()), _CERO
        )
        if suma < 0:
            for fila in propias:
                fila.valores = {mes: -valor for mes, valor in fila.valores.items()}
            analisis.advertencias.append(
                f"El archivo trae {nombre} en negativo; los convertimos a positivo."
            )
    for fila in filas:
        fila.valores = _con_signo(fila)


# --- Entry point -------------------------------------------------------------------------


def _decimales(hojas: list[Hoja], opciones: Opciones, analisis: Analisis) -> dict[str, str]:
    """Decimal separator of each file; asks when nothing in it settles the matter."""
    por_archivo: dict[str, set[str]] = defaultdict(set)
    for hoja in hojas:
        if hoja.oficial:
            por_archivo[hoja.archivo].add(".")
            continue
        crudas, _ = _separar(hoja)
        for cruda in crudas:
            for valor in cruda.numeros.values():
                if isinstance(valor, str) and (indicio := _indicio_decimal(valor)):
                    por_archivo[hoja.archivo].add(indicio)
    resultado = {}
    for hoja in hojas:
        indicios = por_archivo[hoja.archivo]
        seguros = indicios - {"?"}
        if len(seguros) == 1:
            resultado[hoja.archivo] = next(iter(seguros))
        else:
            if indicios and opciones.decimal is None:
                analisis.preguntas.add("DECIMAL")
            resultado[hoja.archivo] = opciones.decimal or "."
    return resultado


def _leer_hoja(hoja: Hoja, decimal: str, opciones: Opciones, analisis: Analisis) -> list[Fila]:
    crudas, inicio = _separar(hoja)
    if not any(cruda.numeros for cruda in crudas):
        return []
    columnas = {columna for cruda in crudas for columna in cruda.numeros}
    meses = _meses_por_columna(hoja, inicio, columnas)
    titulo, desde_enero = _titulo(hoja, inicio)
    analisis.parece_acumulado = analisis.parece_acumulado or desde_enero
    unica: int | None = None
    periodo = opciones.periodo or titulo
    if not meses:
        unica, elegida = _columna_unica(hoja, crudas, inicio)
        if elegida:
            analisis.advertencias.append(
                f"La hoja «{hoja.nombre}» tiene varias columnas de valores y ninguna dice el "
                f"mes; usamos «{elegida}»."
            )
        if periodo is None:
            analisis.preguntas.add("PERIODO")
    filas = []
    for cruda in crudas:
        valores: dict[date, Decimal] = {}
        for columna, valor in cruda.numeros.items():
            mes = meses.get(columna) if meses else periodo
            if mes is None or (not meses and unica is not None and columna != unica):
                continue
            numero = a_numero(valor, decimal)
            if numero is not None:
                valores[mes] = numero.quantize(_CENTAVO, rounding=ROUND_HALF_UP)
        partes = tuple(p for p in re.split(r"[.\-]", cruda.codigo) if p)
        nombre = normalizar(cruda.nombre)
        codigo = "".join(partes)
        filas.append(
            Fila(
                codigo,
                partes,
                cruda.nombre,
                nombre,
                valores,
                resta=catalogo.resta(codigo, nombre, cruda.nombre),
            )
        )
    if any(
        (cruda.fila, columna) in hoja.sin_resultado
        for cruda in crudas
        if not re.match(r"total|diferencia|utilidad", normalizar(cruda.nombre))
        for columna in (meses or columnas)
    ):
        analisis.advertencias.append(
            f"La hoja «{hoja.nombre}» tiene fórmulas sin resultado guardado. Ábrela en Excel, "
            "guárdala y vuelve a subirla."
        )
    return filas


def _revisar_totales(filas: list[Fila], analisis: Analisis) -> None:
    avisos = 0
    for i, fila in enumerate(filas):
        if not (fila.codigo and fila.total and fila.concepto and any(fila.valores.values())):
            continue
        suma: dict[date, Decimal] = defaultdict(lambda: _CERO)
        for hija in filas[i + 1 :]:
            if not hija.codigo or not _es_ancestro(fila.partes, hija.partes):
                break
            if not hija.total:
                for mes, valor in hija.valores.items():
                    suma[mes] += valor
        for mes, valor in fila.valores.items():
            diferencia = suma[mes] - valor
            if abs(diferencia) > TOLERANCIA and avisos < 5:
                avisos += 1
                analisis.advertencias.append(
                    f"«{fila.original or fila.codigo}» dice {valor} en {mes:%m/%Y}, pero sus "
                    f"cuentas suman {suma[mes]}. Usamos las cuentas."
                )


def analizar(hojas: list[Hoja], opciones: Opciones) -> Analisis:
    analisis = Analisis()
    decimales = _decimales(hojas, opciones, analisis)
    balance: dict[date, dict[str, Decimal]] = defaultdict(dict)
    resultados: dict[date, dict[str, Decimal]] = defaultdict(dict)
    utilidades: dict[date, Decimal] = {}
    cuentas: dict[str, Fila] = {}
    for hoja in hojas:
        filas = _leer_hoja(hoja, decimales[hoja.archivo], opciones, analisis)
        _clasificar(filas, opciones)
        _marcar_totales_sin_codigo(filas)
        _usar_padres_sin_detalle(filas)
        _usar_totales_unicos(filas)
        _normalizar_signos(filas, analisis)
        _revisar_totales(filas, analisis)
        for fila in filas:
            if fila.total:
                if _es_utilidad_neta(fila):
                    utilidades.update(fila.valores)
                continue
            if not any(fila.valores.values()) and not fila.concepto:
                continue
            if not fila.valores:
                continue
            if fila.clave in cuentas:
                previa = cuentas[fila.clave]
                for mes, valor in fila.valores.items():
                    previa.valores[mes] = previa.valores.get(mes, _CERO) + valor
            else:
                cuentas[fila.clave] = fila
            _acumular(fila, opciones, balance, resultados)
    analisis.cuentas = list(cuentas.values())
    analisis.tiene_balance = bool(balance)
    analisis.tiene_resultados = bool(resultados)
    meses = sorted({*balance, *resultados, *(m for c in analisis.cuentas for m in c.valores)})
    if len(meses) > MAX_MESES:
        analisis.advertencias.append(
            f"El archivo trae {len(meses)} meses; leímos los {MAX_MESES} más recientes."
        )
        meses = meses[-MAX_MESES:]
    for periodo in meses:
        del_mes, faltantes = _del_mes(periodo, resultados, opciones)
        analisis.meses.append(
            Mes(
                periodo,
                {
                    codigo: valor.quantize(_CENTAVO)
                    for codigo, valor in sorted({**balance.get(periodo, {}), **del_mes}.items())
                },
                utilidades.get(periodo),
                _utilidad(resultados[periodo]) if periodo in resultados else None,
                faltantes,
            )
        )
    return analisis


def _es_utilidad_neta(fila: Fila) -> bool:
    if fila.codigo == "79":
        return True
    return (
        fila.seccion not in {None, "PATRIMONIO"}
        and re.search(r"^(utilidad|ganancia|perdida|resultado)\b", fila.nombre) is not None
        and re.search(r"net[ao]|ejercicio|periodo", fila.nombre) is not None
        and re.search(r"antes|operaci", fila.nombre) is None
    )


def _acumular(
    fila: Fila,
    opciones: Opciones,
    balance: dict[date, dict[str, Decimal]],
    resultados: dict[date, dict[str, Decimal]],
) -> None:
    concepto = fila.concepto
    if not concepto or concepto == OMITIR:
        return
    if concepto == "INVENTARIOS" and opciones.sin_inventarios:
        concepto = "OTROS_ACTIVOS_CORRIENTES"
    destino = balance if concepto in catalogo.CONCEPTOS_BALANCE else resultados
    codigos = [concepto]
    if concepto in {"COSTO_VENTAS", "GASTOS_ADMINISTRACION", "GASTOS_VENTAS"}:
        extra = catalogo.informativo(fila.codigo if fila.origen == "CODIGO" else "", fila.nombre)
        codigos += [extra] if extra else []
    for mes, valor in fila.valores.items():
        for codigo in codigos:
            destino[mes][codigo] = destino[mes].get(codigo, _CERO) + valor


def _utilidad(valores: Mapping[str, Decimal]) -> Decimal:
    return sum(
        (
            valor if codigo in catalogo.INGRESOS else -valor
            for codigo, valor in valores.items()
            if codigo not in catalogo.INFORMATIVOS
        ),
        _CERO,
    )


def _del_mes(
    periodo: date, resultados: Mapping[date, Mapping[str, Decimal]], opciones: Opciones
) -> tuple[dict[str, Decimal], list[date]]:
    """Monthly results; an accumulated statement is reduced by what came before it."""
    actual = resultados.get(periodo)
    if actual is None:
        return {}, []
    if not opciones.acumulado or periodo.month == 1:
        return dict(actual), []
    previo = max(
        (mes for mes in resultados if mes < periodo and mes.year == periodo.year), default=None
    )
    base = dict(resultados[previo]) if previo else {}
    siguiente = sumar_meses(previo, 1) if previo else date(periodo.year, 1, 1)
    faltantes = []
    sin_base: set[str] = set()
    while siguiente < periodo:
        confirmado = opciones.confirmados.get(siguiente)
        if confirmado is None:
            faltantes.append(siguiente)
        else:
            sin_base |= catalogo.INFORMATIVOS - confirmado.keys()
            for codigo in catalogo.CONCEPTOS_RESULTADOS | catalogo.INFORMATIVOS:
                base[codigo] = base.get(codigo, _CERO) + confirmado.get(codigo, _CERO)
        siguiente = sumar_meses(siguiente, 1)
    if faltantes:
        return {}, faltantes
    # A concept missing now but present before would otherwise disappear from the year.
    anteriores = {codigo for codigo, valor in base.items() if valor}
    return {
        codigo: actual.get(codigo, _CERO) - base.get(codigo, _CERO)
        for codigo in (actual.keys() | anteriores) - sin_base
    }, []
