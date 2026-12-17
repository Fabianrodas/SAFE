"""Preview and save imported statements on top of the existing financial drafts."""

import asyncio
from collections.abc import Iterable, Sequence
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, UnprocessableError
from app.core.periods import sumar_meses
from app.modules.finance.drafts import (
    ECUADOR_TIMEZONE,
    NO_ACTIVITY_MOVEMENT_CODES,
    _company_context,
    _input_concepts,
    _record_values,
    _record_values_by_id,
    confirm_financial_record,
    save_financial_draft,
)
from app.modules.finance.importing import catalogo
from app.modules.finance.importing.analisis import Analisis, Fila, Opciones, analizar
from app.modules.finance.importing.esquemas import (
    CuentaImportada,
    GuardarImportacion,
    ImportacionGuardada,
    MesImportado,
    OpcionesImportacion,
    VistaPreviaImportacion,
)
from app.modules.finance.importing.lectura import ArchivoInvalidoError, leer_archivo
from app.modules.finance.importing.plantilla import crear_plantilla
from app.modules.finance.indicators import records_variables

_ASIGNABLES = catalogo.CONCEPTOS | {catalogo.OMITIR}


def _mes_actual() -> date:
    return datetime.now(ECUADOR_TIMEZONE).date().replace(day=1)


async def plantilla_financiera(session: AsyncSession, user_id: UUID, company_id: UUID) -> bytes:
    await _company_context(session, user_id, company_id)
    return await asyncio.to_thread(crear_plantilla, sumar_meses(_mes_actual(), -1))


def _analizar_archivos(archivos: Sequence[tuple[str, bytes]], opciones: Opciones) -> Analisis:
    hojas = []
    for nombre, contenido in archivos:
        try:
            hojas += leer_archivo(nombre, contenido)
        except ArchivoInvalidoError as exc:
            raise UnprocessableError("FINANCIAL_IMPORT_FILE_INVALID", f"{nombre}: {exc}") from exc
    return analizar(hojas, opciones)


async def _resultados_confirmados(
    session: AsyncSession, company_id: UUID
) -> dict[date, dict[str, Decimal]]:
    rows = (
        await session.execute(
            text(
                "SELECT periodo,registro_financiero_id FROM public.registro_financiero "
                "WHERE empresa_id=:company_id AND estado='VIGENTE' AND cierre_completo "
                "ORDER BY periodo DESC LIMIT 60"
            ),
            {"company_id": company_id},
        )
    ).all()
    valores = await records_variables(session, [row.registro_financiero_id for row in rows])
    return {row.periodo: valores[row.registro_financiero_id] for row in rows}


async def previsualizar_importacion(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    archivos: Sequence[tuple[str, bytes]],
    opciones: OpcionesImportacion,
) -> VistaPreviaImportacion:
    company = await _company_context(session, user_id, company_id)
    _validar_asignables(opciones.asignaciones.values())
    if opciones.periodo is not None and opciones.periodo.day != 1:
        raise UnprocessableError(
            "FINANCIAL_PERIOD_INVALID", "El periodo debe ser el primer día del mes."
        )
    conceptos = await _input_concepts(session, company["cluster_id"])
    recordadas = {
        row.clave: row.concepto
        for row in await session.execute(
            text(
                "SELECT clave,concepto FROM public.cuenta_importacion_empresa "
                "WHERE empresa_id=:company_id"
            ),
            {"company_id": company_id},
        )
    }
    analisis = await asyncio.to_thread(
        _analizar_archivos,
        archivos,
        Opciones(
            acumulado=opciones.acumulado,
            periodo=opciones.periodo,
            decimal=opciones.decimal,
            asignaciones={**recordadas, **opciones.asignaciones},
            sin_inventarios="INVENTARIOS" not in conceptos,
            confirmados=(
                await _resultados_confirmados(session, company_id) if opciones.acumulado else {}
            ),
        ),
    )
    if not analisis.cuentas and not analisis.preguntas:
        raise UnprocessableError(
            "FINANCIAL_IMPORT_EMPTY",
            "No encontramos cuentas con valores en el archivo. Revisa que tenga una columna con "
            "el nombre de la cuenta y otra con su valor, o usa la plantilla de SAFE.",
        )
    registros = {
        row.periodo: row
        for row in await session.execute(
            text(
                "SELECT DISTINCT ON (periodo) periodo,estado,registro_financiero_id "
                "FROM public.registro_financiero "
                "WHERE empresa_id=:company_id AND estado IN ('BORRADOR','VIGENTE') "
                "AND periodo=ANY(:periodos) ORDER BY periodo,(estado='BORRADOR') DESC"
            ),
            {"company_id": company_id, "periodos": [mes.periodo for mes in analisis.meses]},
        )
    }
    guardados = await _record_values_by_id(
        session, [row.registro_financiero_id for row in registros.values()]
    )
    mes_actual = _mes_actual()
    return VistaPreviaImportacion(
        preguntas=sorted(analisis.preguntas),
        parece_acumulado=analisis.parece_acumulado,
        tiene_balance=analisis.tiene_balance,
        tiene_resultados=analisis.tiene_resultados,
        inventarios_en_otros="INVENTARIOS" not in conceptos
        and any(c.concepto == "INVENTARIOS" for c in analisis.cuentas),
        rubros=sorted(catalogo.CONCEPTOS & conceptos.keys()),
        advertencias=analisis.advertencias[:20],
        cuentas=[_cuenta(fila) for fila in analisis.cuentas],
        meses=[
            MesImportado(
                periodo=mes.periodo,
                cerrado=mes.periodo < mes_actual,
                registro=registros[mes.periodo].estado if mes.periodo in registros else "NINGUNO",
                valores={codigo: str(valor) for codigo, valor in mes.valores.items()},
                valores_guardados=(
                    guardados[registros[mes.periodo].registro_financiero_id]
                    if mes.periodo in registros
                    else {}
                ),
                utilidad_leida=_texto(mes.utilidad_leida),
                utilidad_archivo=_texto(mes.utilidad_archivo),
                meses_previos_faltantes=mes.meses_previos_faltantes,
            )
            for mes in analisis.meses
        ],
    )


def _texto(valor: Decimal | None) -> str | None:
    return str(valor) if valor is not None else None


def _cuenta(fila: Fila) -> CuentaImportada:
    seccion = fila.seccion or ""
    estado = (
        "BALANCE"
        if seccion.startswith(("ACTIVO", "PASIVO", "PATRIMONIO"))
        else "RESULTADOS"
        if seccion
        else None
    )
    return CuentaImportada(
        clave=fila.clave,
        codigo=fila.codigo,
        nombre=fila.original or f"Cuenta {fila.codigo}",
        estado_financiero=estado,
        concepto=fila.concepto,
        origen=fila.origen,
        sugerencia=catalogo.sugerencia(fila.seccion) if fila.concepto is None else None,
        valor=str(fila.valores[max(fila.valores)]),
    )


def _validar_asignables(conceptos: Iterable[str]) -> None:
    if not set(conceptos) <= _ASIGNABLES:
        raise UnprocessableError(
            "FINANCIAL_IMPORT_CONCEPT_INVALID", "Elige un rubro disponible para cada cuenta."
        )


async def guardar_importacion(
    session: AsyncSession, user_id: UUID, company_id: UUID, carga: GuardarImportacion
) -> ImportacionGuardada:
    """Save every month or none; the caller owns the transaction."""
    await _company_context(session, user_id, company_id)
    _validar_asignables([item.concepto for item in carga.asignaciones])
    mes_actual = _mes_actual()
    confirmar = set(carga.confirmar)
    for mes in sorted(carga.meses, key=lambda item: item.periodo):
        etiqueta = f"{mes.periodo:%m/%Y}"
        if mes.periodo > mes_actual:
            raise UnprocessableError(
                "FINANCIAL_IMPORT_FUTURE_PERIOD", f"{etiqueta}: ese mes todavía no empieza."
            )
        try:
            registro = await _guardar_mes(session, user_id, company_id, mes.periodo, mes.valores)
            if mes.periodo in confirmar:
                await confirm_financial_record(session, user_id, company_id, registro)
        except AppError as exc:
            raise type(exc)(
                exc.code, f"{etiqueta}: {exc.message}", field_errors=exc.field_errors
            ) from exc
    if carga.asignaciones:
        await session.execute(
            text(
                "INSERT INTO public.cuenta_importacion_empresa "
                "(empresa_id,clave,nombre,concepto) "
                "VALUES (:company_id,:clave,:nombre,:concepto) "
                "ON CONFLICT (empresa_id,clave) DO UPDATE "
                "SET nombre=excluded.nombre,concepto=excluded.concepto,updated_at=now()"
            ),
            [
                {"company_id": company_id, **item.model_dump()}
                for item in {a.clave: a for a in carga.asignaciones}.values()
            ],
        )
    return ImportacionGuardada(
        borradores=sorted(m.periodo for m in carga.meses if m.periodo not in confirmar),
        confirmados=sorted(confirmar),
    )


async def _guardar_mes(
    session: AsyncSession,
    user_id: UUID,
    company_id: UUID,
    periodo: date,
    valores: dict[str, str],
) -> UUID:
    previo = (
        await session.execute(
            text(
                "SELECT registro_financiero_id,estado,observaciones,sin_actividad "
                "FROM public.registro_financiero WHERE empresa_id=:company_id "
                "AND periodo=:periodo AND estado IN ('BORRADOR','VIGENTE') "
                "ORDER BY (estado='BORRADOR') DESC LIMIT 1"
            ),
            {"company_id": company_id, "periodo": periodo},
        )
    ).one_or_none()
    # A new version keeps what the statements do not carry, such as cash flows.
    if previo is not None and previo.estado == "VIGENTE":
        valores = {**await _record_values(session, previo.registro_financiero_id), **valores}
    sin_actividad = (
        previo is not None
        and previo.estado == "BORRADOR"
        and previo.sin_actividad
        and not _tiene_movimientos(valores)
    )
    guardado = await save_financial_draft(
        session,
        user_id,
        company_id,
        periodo,
        valores,
        previo.observaciones if previo is not None else None,
        sin_actividad=sin_actividad,
    )
    return UUID(str(guardado["id"]))


def _tiene_movimientos(valores: dict[str, str]) -> bool:
    try:
        return any(
            Decimal(valor)
            for codigo, valor in valores.items()
            if codigo in NO_ACTIVITY_MOVEMENT_CODES
        )
    except InvalidOperation:
        return True  # The draft validation reports the exact field.
