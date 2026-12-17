"""Account, month and sign recognition over the layouts accountants usually export."""

import io
import zipfile
from datetime import date
from decimal import Decimal

import openpyxl
import pytest

from app.modules.finance.importing.analisis import Analisis, Opciones, a_periodo, analizar
from app.modules.finance.importing.catalogo import CONCEPTOS
from app.modules.finance.importing.lectura import ArchivoInvalidoError, Hoja, leer_archivo
from app.modules.finance.importing.plantilla import crear_plantilla

NOV = date(2026, 11, 1)
OCT = date(2026, 10, 1)


def libro(**hojas: list[list[object]]) -> bytes:
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for nombre, filas in hojas.items():
        hoja = wb.create_sheet(nombre)
        for fila in filas:
            hoja.append(fila)
    salida = io.BytesIO()
    wb.save(salida)
    return salida.getvalue()


def leer(*filas: list[object], **opciones: object) -> Analisis:
    return analizar(leer_archivo("a.xlsx", libro(Hoja=list(filas))), Opciones(**opciones))  # type: ignore[arg-type]


def valores(analisis: Analisis, periodo: date = NOV) -> dict[str, int | float]:
    mes = next(m for m in analisis.meses if m.periodo == periodo)
    return {codigo: float(valor) for codigo, valor in mes.valores.items()}


def pendientes(analisis: Analisis) -> list[str]:
    return [c.original for c in analisis.cuentas if c.concepto is None]


OFICIAL = [
    ["EMPRESA DE PRUEBA S.A."],
    ["ESTADO DE SITUACIÓN FINANCIERA AL 30 DE NOVIEMBRE DE 2026"],
    ["CÓDIGO", "CUENTA", "SALDO"],
    [1, "ACTIVO", 44300],
    [101, "ACTIVO CORRIENTE", 28300],
    [10101, "EFECTIVO Y EQUIVALENTES AL EFECTIVO", 14400],
    [1010101, "Caja chica Quito", 400],
    [1010102, "Banco Pichincha", 14000],
    [10102, "ACTIVOS FINANCIEROS", 8900],
    [1010205, "CLIENTES NO RELACIONADOS", 9100],
    [1010209, "(-) PROVISIÓN CUENTAS INCOBRABLES", 200],
    [10103, "INVENTARIOS", 4000],
    [10105, "ACTIVOS POR IMPUESTOS CORRIENTES", 1000],
    [102, "ACTIVO NO CORRIENTE", 16000],
    [10201, "PROPIEDADES, PLANTA Y EQUIPO", 15000],
    [1020109, "VEHÍCULOS", 20000],
    [1020112, "(-) DEPRECIACIÓN ACUMULADA", -5000],
    [10204, "ACTIVO INTANGIBLE", 1000],
    [2, "PASIVO", 17600],
    [201, "PASIVO CORRIENTE", 9100],
    [20103, "CUENTAS Y DOCUMENTOS POR PAGAR", 6600],
    [20104, "OBLIGACIONES CON INSTITUCIONES FINANCIERAS", 2000],
    [20107, "OTRAS OBLIGACIONES CORRIENTES", 500],
    [202, "PASIVO NO CORRIENTE", 8500],
    [20203, "OBLIGACIONES CON INSTITUCIONES FINANCIERAS", 8000],
    [20207, "PROVISIONES POR BENEFICIOS A EMPLEADOS", 500],
    [3, "PATRIMONIO NETO", 26700],
    [301, "CAPITAL", 15000],
    [304, "RESERVAS", 1000],
    [306, "RESULTADOS ACUMULADOS", 700],
    [307, "RESULTADOS DEL EJERCICIO", 10000],
]
BALANCE = {
    "EFECTIVO": 14400,
    "CUENTAS_COBRAR": 8900,
    "INVENTARIOS": 4000,
    "OTROS_ACTIVOS_CORRIENTES": 1000,
    "ACTIVO_FIJO_NETO": 15000,
    "OTROS_ACTIVOS_NO_CORRIENTES": 1000,
    "CUENTAS_PAGAR": 6600,
    "DEUDA_CORTO_PLAZO": 2000,
    "OTROS_PASIVOS_CORRIENTES": 500,
    "DEUDA_LARGO_PLAZO": 8000,
    "OTROS_PASIVOS_NO_CORRIENTES": 500,
    "CAPITAL_SOCIAL": 15000,
    "RESULTADOS_ACUMULADOS": 11700,
}


def test_official_balance_uses_accounts_and_never_totals() -> None:
    analisis = leer(*OFICIAL)
    assert valores(analisis) == BALANCE
    assert pendientes(analisis) == []
    assert analisis.advertencias == []


def test_official_income_statement_includes_workers_share_with_tax() -> None:
    analisis = leer(
        ["Estado de resultado integral - noviembre 2026"],
        ["Código", "Cuenta", "Valor"],
        [41, "INGRESOS DE ACTIVIDADES ORDINARIAS", 52000],
        [4101, "VENTA DE BIENES", 52200],
        [4111, "(-) DEVOLUCIONES EN VENTAS", 200],
        [51, "COSTO DE VENTAS Y PRODUCCIÓN", 23000],
        [42, "GANANCIA BRUTA", 29000],
        [43, "OTROS INGRESOS", 500],
        [52, "GASTOS", 13200],
        [5201, "GASTOS DE VENTA", 4000],
        [520101, "SUELDOS, SALARIOS", 4000],
        [5202, "GASTOS ADMINISTRATIVOS", 8000],
        [520201, "SUELDOS, SALARIOS", 8000],
        [5203, "GASTOS FINANCIEROS", 700],
        [5204, "OTROS GASTOS", 500],
        [60, "GANANCIA ANTES DE 15% A TRABAJADORES", 16300],
        [61, "15% PARTICIPACIÓN TRABAJADORES", 2445],
        [63, "IMPUESTO A LA RENTA CAUSADO", 1000],
        [79, "GANANCIA NETA DEL PERIODO", 12855],
    )
    assert valores(analisis) == {
        "INGRESOS_OPERACIONALES": 52000,
        "OTROS_INGRESOS": 500,
        "COSTO_VENTAS": 23000,
        "GASTOS_VENTAS": 4000,
        "GASTOS_ADMINISTRACION": 8000,
        "GASTOS_FINANCIEROS": 700,
        "OTROS_GASTOS_OPERACIONALES": 500,
        "IMPUESTO_RENTA": 3445,
        "COSTO_LABORAL": 12000,
    }
    assert analisis.meses[0].utilidad_archivo == analisis.meses[0].utilidad_leida == 12855
    assert pendientes(analisis) == []


def test_official_txt_without_names() -> None:
    texto = "1 26000.00\n101 26000.00\n10101 26000.00\n10103 0.00\n3 26000.00\n301 26000.00\n"
    hojas = leer_archivo("situacionFinanciera.txt", texto.encode())
    assert analizar(hojas, Opciones()).preguntas == {"PERIODO"}
    analisis = analizar(hojas, Opciones(periodo=NOV))
    assert valores(analisis) == {"EFECTIVO": 26000, "INVENTARIOS": 0, "CAPITAL_SOCIAL": 26000}


def test_private_chart_with_colliding_codes_follows_names_and_parents() -> None:
    analisis = leer(
        ["Código", "Cuenta", "nov-2026"],
        ["1.1", "ACTIVO CORRIENTE", 900],
        ["1.1.01", "CAJA BANCOS", 900],
        ["1.1.01.01", "Produbanco", 900],
        ["4.1", "VENTAS", 5000],
        ["4.1.01", "Ventas tarifa 15%", 5000],
        ["5.1", "GASTOS ADMINISTRATIVOS", 800],
        ["5.1.01", "Sueldos y salarios", 600],
        ["5.1.02", "Arriendos", 200],
        ["5.2", "GASTOS DE VENTAS", 300],
        ["5.2.01", "Publicidad", 300],
        ["5.3", "COSTO DE VENTAS", 2000],
        ["9.9", "CUENTA PUENTE", 10],
    )
    assert valores(analisis) == {
        "EFECTIVO": 900,
        "INGRESOS_OPERACIONALES": 5000,
        "GASTOS_ADMINISTRACION": 800,
        "GASTOS_VENTAS": 300,
        "COSTO_VENTAS": 2000,
        "COSTO_LABORAL": 600,
    }
    assert pendientes(analisis) == ["CUENTA PUENTE"]


SIN_CODIGO = [
    ["Balance general al 30/11/2026"],
    ["Cuenta", "Valor"],
    ["ACTIVO"],
    ["Activo corriente"],
    ["Caja", 400],
    ["Bancos", 14000],
    ["Clientes", 9100],
    ["Provisión para cuentas incobrables", 200],
    ["Inventario de mercadería", 4000],
    ["Crédito tributario IVA", 1000],
    ["Total activo corriente", 28300],
    ["Activo no corriente"],
    ["Muebles y enseres", 20000],
    ["Depreciación acumulada", 5000],
    ["Software", 1000],
    ["Total activo", 44300],
    ["PASIVO"],
    ["Pasivo corriente"],
    ["Proveedores", 6600],
    ["Préstamo bancario", 2000],
    ["IESS por pagar", 500],
    ["Pasivo a largo plazo"],
    ["Préstamo bancario", 8000],
    ["Jubilación patronal", 500],
    ["Total pasivo", 17600],
    ["PATRIMONIO"],
    ["Capital social", 15000],
    ["Reserva legal", 1000],
    ["Utilidades acumuladas", 700],
    ["Utilidad del ejercicio", 10000],
    ["Total pasivo y patrimonio", 44300],
]


def test_names_without_codes_use_their_section() -> None:
    analisis = leer(*SIN_CODIGO)
    assert valores(analisis) == BALANCE
    assert pendientes(analisis) == []


def test_income_names_with_and_without_detail() -> None:
    analisis = leer(
        ["Estado de resultados del 1 al 30 de noviembre de 2026"],
        ["Ventas netas", 52200],
        ["Costo de ventas", 23000],
        ["Utilidad bruta", 29200],
        ["Gastos de administración"],
        ["Sueldos", 6000],
        ["Depreciación", 600],
        ["Intereses por mora", 1400],
        ["Total gastos de administración", 8000],
        ["Gastos de ventas", 4000],
        ["Publicidad", 1000],
        ["Comisiones", 3000],
        ["Gastos financieros", 700],
        ["Otros ingresos", 500],
        ["Utilidad antes de participación e impuestos", 17000],
        ["15% participación trabajadores", 2550],
        ["Impuesto a la renta", 1000],
        ["Utilidad neta", 13450],
    )
    assert valores(analisis) == {
        "INGRESOS_OPERACIONALES": 52200,
        "COSTO_VENTAS": 23000,
        "GASTOS_ADMINISTRACION": 8000,
        "GASTOS_VENTAS": 4000,
        "GASTOS_FINANCIEROS": 700,
        "OTROS_INGRESOS": 500,
        "IMPUESTO_RENTA": 3550,
        "COSTO_LABORAL": 6000,
        "DEPRECIACION": 600,
    }
    assert analisis.meses[0].utilidad_leida == analisis.meses[0].utilidad_archivo == 13450


def test_heading_with_amount_is_an_account_when_next_rows_do_not_add_up() -> None:
    analisis = leer(
        ["Noviembre 2026"],
        ["Ventas", 1000],
        ["Gastos de administración", 300],
        ["Depreciaciones", 50],
        ["Gastos de ventas", 100],
    )
    assert valores(analisis)["GASTOS_ADMINISTRACION"] == 300
    assert pendientes(analisis) == ["Depreciaciones"]


def test_total_without_detail_is_used_once() -> None:
    analisis = leer(
        ["nov-26"], ["Ingresos"], ["Ventas", 900], ["Total gastos administrativos", 400]
    )
    assert valores(analisis) == {"INGRESOS_OPERACIONALES": 900, "GASTOS_ADMINISTRACION": 400}


def test_monthly_columns_ignore_other_columns() -> None:
    analisis = leer(
        ["Cuenta", date(2026, 10, 31), "Noviembre 2026", "Variación"],
        ["Ventas", 100, 150, 50],
        ["Costo de ventas", 40, 60, 20],
    )
    assert valores(analisis, OCT) == {"INGRESOS_OPERACIONALES": 100, "COSTO_VENTAS": 40}
    assert valores(analisis) == {"INGRESOS_OPERACIONALES": 150, "COSTO_VENTAS": 60}


def test_trial_balance_picks_the_final_balance() -> None:
    analisis = leer(
        ["Balance de comprobación noviembre 2026"],
        ["Código", "Cuenta", "Saldo anterior", "Debe", "Haber", "Saldo final"],
        ["1.1", "ACTIVO CORRIENTE", 10, 5, 3, 12],
        ["1.1.1", "Bancos", 10, 5, 3, 12],
    )
    assert valores(analisis) == {"EFECTIVO": 12}
    assert "saldo final" in analisis.advertencias[0]


def test_credit_balances_are_turned_positive() -> None:
    analisis = leer(
        ["Noviembre 2026"],
        ["Activo corriente"],
        ["Bancos", 100],
        ["Pasivo corriente"],
        ["Proveedores", -30],
        ["Patrimonio"],
        ["Capital social", -80],
        ["Pérdida del ejercicio", 10],
    )
    assert valores(analisis) == {
        "EFECTIVO": 100,
        "CUENTAS_PAGAR": 30,
        "CAPITAL_SOCIAL": 80,
        "RESULTADOS_ACUMULADOS": -10,
    }
    assert "negativo" in analisis.advertencias[0]


def test_accumulated_statement_uses_file_then_saved_months() -> None:
    filas = (["Cuenta", "Sep 2026", "Nov 2026"], ["Ventas", 900, 1150])
    sin_octubre = leer(*filas, acumulado=True)
    assert sin_octubre.meses[1].meses_previos_faltantes == [OCT]
    assert sin_octubre.meses[1].valores == {}
    enero_a_agosto = {
        date(2026, m, 1): {"INGRESOS_OPERACIONALES": Decimal(100)} for m in range(1, 9)
    }
    analisis = leer(
        *filas,
        acumulado=True,
        confirmados={**enero_a_agosto, OCT: {"INGRESOS_OPERACIONALES": Decimal(120)}},
    )
    assert valores(analisis, date(2026, 9, 1)) == {"INGRESOS_OPERACIONALES": 100}
    assert valores(analisis) == {"INGRESOS_OPERACIONALES": 130}


def test_january_accumulated_is_the_month_and_year_does_not_cross() -> None:
    analisis = leer(
        ["Cuenta", "dic 2025", "ene 2026"],
        ["Ventas", 1200, 90],
        acumulado=True,
        confirmados={},
    )
    assert valores(analisis, date(2026, 1, 1)) == {"INGRESOS_OPERACIONALES": 90}
    assert len(analisis.meses[0].meses_previos_faltantes) == 11


def test_range_from_january_is_reported_as_accumulated() -> None:
    titulo = "Estado de resultados del 1 de enero al 30 de noviembre de 2026"
    assert leer([titulo], ["Ventas", 10]).parece_acumulado is True
    assert leer(["Del 1 al 30 de noviembre de 2026"], ["Ventas", 10]).parece_acumulado is False


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("Ventas;1.234,50\nCosto de ventas;(1.000)\n", (1234.5, 1000)),
        ('Ventas,"1,234.50"\nCosto de ventas,"1,000"\n', (1234.5, 1000)),
        ("Ventas;$ 1234,5\nCosto de ventas;1000\n", (1234.5, 1000)),
    ],
)
def test_number_formats(texto: str, esperado: tuple[float, float]) -> None:
    analisis = analizar(leer_archivo("r.csv", texto.encode("cp1252")), Opciones(periodo=NOV))
    assert tuple(valores(analisis).values())[::-1] == esperado
    assert analisis.preguntas == set()


def test_ambiguous_thousands_are_asked_not_guessed() -> None:
    hojas = leer_archivo("r.csv", b"Ventas;1.234\nCosto de ventas;2.000\n")
    assert "DECIMAL" in analizar(hojas, Opciones(periodo=NOV)).preguntas
    analisis = analizar(hojas, Opciones(periodo=NOV, decimal=","))
    assert analisis.preguntas == set()
    assert valores(analisis) == {"INGRESOS_OPERACIONALES": 1234, "COSTO_VENTAS": 2000}


def test_remembered_accounts_win_and_can_be_left_out() -> None:
    filas = (["Noviembre 2026"], ["Activo corriente"], ["Fideicomiso", 70], ["Bancos", 30])
    pendiente = leer(*filas)
    assert pendientes(pendiente) == ["Fideicomiso"]
    clave = pendiente.cuentas[0].clave
    assert valores(leer(*filas, asignaciones={clave: "EFECTIVO"})) == {"EFECTIVO": 100}
    assert valores(leer(*filas, asignaciones={clave: "OMITIR"})) == {"EFECTIVO": 30}


def test_sector_without_inventories_keeps_the_balance_squared() -> None:
    analisis = leer(*OFICIAL, sin_inventarios=True)
    assert valores(analisis)["OTROS_ACTIVOS_CORRIENTES"] == 5000
    assert "INVENTARIOS" not in valores(analisis)


def test_parent_mismatch_is_reported() -> None:
    analisis = leer(
        ["nov 2026"],
        [101, "ACTIVO CORRIENTE"],
        [102, "ACTIVO NO CORRIENTE"],
        [10101, "EFECTIVO Y EQUIVALENTES", 100],
        [1010101, "Caja", 60],
    )
    assert valores(analisis) == {"EFECTIVO": 60}
    assert "suman 60" in analisis.advertencias[0]


def test_formula_without_saved_result_is_reported() -> None:
    contenido = libro(H=[["nov 2026"], ["Ventas", "=10+5"], ["Costo de ventas", 5]])
    analisis = analizar(leer_archivo("a.xlsx", contenido), Opciones())
    assert "fórmulas sin resultado" in analisis.advertencias[0]


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("Noviembre de 2026", NOV),
        ("nov-26", NOV),
        ("30/11/2026", NOV),
        ("2026-11", NOV),
        ("11/2026", NOV),
        ("Del 1 de octubre de 2026 al 30 de noviembre de 2026", NOV),
        ("Variación", None),
        ("13/2026", None),
    ],
)
def test_month_names(texto: str, esperado: date | None) -> None:
    assert a_periodo(texto) == esperado


@pytest.mark.parametrize(
    ("nombre", "contenido", "mensaje"),
    [
        ("a.xlsx", b"", "vacío"),
        ("a.xlsx", b"\xd0\xcf\x11\xe0" + b"0" * 20, "clave"),
        ("a.xls", b"\xd0\xcf\x11\xe0" + b"0" * 20, "clave"),
        ("a.xlsx", b"no es un zip", "No pudimos leer"),
        ("a.csv", b"PK\x03\x04abc", "no corresponde"),
        ("a.csv", b"a\x00b", "no es un CSV"),
        ("a.pdf", b"%PDF-1.7", "xlsx"),
        ("a.csv", b"x" * (2 * 1024 * 1024 + 1), "2 MB"),
        ("a.csv", b"Caja;1\n" * 5001, "5.000"),
    ],
)
def test_unusable_files_explain_why(nombre: str, contenido: bytes, mensaje: str) -> None:
    with pytest.raises(ArchivoInvalidoError, match=mensaje):
        leer_archivo(nombre, contenido)


def test_zip_bombs_are_rejected_before_parsing() -> None:
    salida = io.BytesIO()
    with zipfile.ZipFile(salida, "w", zipfile.ZIP_DEFLATED) as paquete:
        paquete.writestr("xl/workbook.xml", "<x/>")
        paquete.writestr("xl/worksheets/sheet1.xml", b"0" * (41 * 1024 * 1024))
    with pytest.raises(ArchivoInvalidoError, match="demasiado grande"):
        leer_archivo("bomba.xlsx", salida.getvalue())


@pytest.mark.parametrize(
    ("xml", "mensaje"),
    [
        (b"<s><row>" + b"<c/>" * 2_001 + b"</row></s>", "demasiado grande"),
        (b"<s>" + b"<i/>" * 1_000_001 + b"</s>", "demasiado grande"),
        (b'<!DOCTYPE s [<!ENTITY a "b">]><s>&a;</s>', "no permitidos"),
    ],
)
def test_hostile_sheets_are_stopped_before_openpyxl(
    xml: bytes, mensaje: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    def no_abrir(*_: object, **__: object) -> None:
        pytest.fail("openpyxl must not see this file")

    monkeypatch.setattr("app.modules.finance.importing.lectura.openpyxl.load_workbook", no_abrir)
    salida = io.BytesIO()
    with zipfile.ZipFile(salida, "w", zipfile.ZIP_DEFLATED) as paquete:
        paquete.writestr("xl/workbook.xml", "<x/>")
        paquete.writestr("xl/worksheets/sheet1.xml", xml)
    with pytest.raises(ArchivoInvalidoError, match=mensaje):
        leer_archivo("a.xlsx", salida.getvalue())


def test_empty_sheets_are_harmless() -> None:
    assert analizar([Hoja("a", "Vacía", [])], Opciones()).meses == []


def test_optional_fields_come_from_details_without_changing_net_income() -> None:
    filas = (
        ["Cuenta", "oct 2026", "nov 2026"],
        ["Ventas", 1000, 2000],
        ["Gastos de administración"],
        ["Sueldos y salarios", 300, 600],
        ["Depreciaciones", 50, 100],
    )
    analisis = leer(*filas)
    assert valores(analisis)["GASTOS_ADMINISTRACION"] == 700
    assert valores(analisis)["COSTO_LABORAL"] == 600
    assert valores(analisis)["DEPRECIACION"] == 100
    assert analisis.meses[1].utilidad_leida == 1300
    anteriores = {date(2026, m, 1): {"INGRESOS_OPERACIONALES": Decimal(10)} for m in range(1, 10)}
    acumulado = valores(leer(*filas, acumulado=True, confirmados=anteriores), OCT)
    # Earlier months never recorded them, so the monthly part is unknown.
    assert acumulado == {"INGRESOS_OPERACIONALES": 910, "GASTOS_ADMINISTRACION": 350}


def test_template_round_trip() -> None:
    plantilla = openpyxl.load_workbook(io.BytesIO(crear_plantilla(NOV)))
    for hoja in ("Balance", "Resultados"):
        for fila in plantilla[hoja].iter_rows(min_row=4):
            if fila[1].value:
                fila[25].value = 10
    salida = io.BytesIO()
    plantilla.save(salida)
    analisis = analizar(leer_archivo("plantilla.xlsx", salida.getvalue()), Opciones())
    assert [mes.periodo for mes in analisis.meses] == [NOV]
    assert valores(analisis) == dict.fromkeys(CONCEPTOS, 10)
    assert pendientes(analisis) == []
    assert analisis.advertencias == []
