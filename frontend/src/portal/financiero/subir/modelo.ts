/** Estado de cada mes leído de un archivo. Funciones puras: aquí vive lo que vale la pena probar. */
import type { FinancialImportPreview } from '@/api/public'
import { BALANCE_TOLERANCE_USD } from '../calculo'
import { formatPeriodo } from '../formato'
import { CODIGO_POR_CAMPO, PASOS_CAMPOS } from '../wizard-steps'

export type MesImportado = FinancialImportPreview['meses'][number]
export type CuentaImportada = FinancialImportPreview['cuentas'][number]
export type Valores = Record<string, string>

export const OMITIR = 'OMITIR'

const rubros = (pasos: (2 | 3 | 4 | 5 | 6 | 7)[]) => pasos.flatMap((paso) => PASOS_CAMPOS[paso])
  .map((campo) => ({ codigo: CODIGO_POR_CAMPO[campo.key], nombre: campo.label, noNegativo: campo.min === 0 }))

/** Rubros que cierran un mes, con los mismos nombres de la carga manual. */
export const GRUPOS = [
  { titulo: 'Activo', estado: 'BALANCE' as const, rubros: rubros([2]) },
  { titulo: 'Pasivo y patrimonio', estado: 'BALANCE' as const, rubros: rubros([3, 4]) },
  { titulo: 'Resultados del mes', estado: 'RESULTADOS' as const, rubros: rubros([5, 6, 7]) },
]
const TODOS = GRUPOS.flatMap((grupo) => grupo.rubros)
const ACTIVO = GRUPOS[0]!.rubros.map((rubro) => rubro.codigo)
const PASIVO_PATRIMONIO = GRUPOS[1]!.rubros.map((rubro) => rubro.codigo)
const INGRESOS = ['INGRESOS_OPERACIONALES', 'OTROS_INGRESOS']
const EGRESOS = GRUPOS[2]!.rubros.map((rubro) => rubro.codigo).filter((codigo) => !INGRESOS.includes(codigo))

export function nombreRubro(codigo: string): string {
  return TODOS.find((rubro) => rubro.codigo === codigo)?.nombre ?? codigo
}

const centavos = (valor: string | undefined) => {
  const numero = Number(valor)
  return valor === undefined || valor.trim() === '' || !Number.isFinite(numero) ? 0 : Math.round(numero * 100)
}
const sumar = (valores: Valores, codigos: string[]) => codigos.reduce((total, codigo) => total + centavos(valores[codigo]), 0)
const vacio = (valor: string | undefined) => valor === undefined || valor.trim() === ''

/** Lo guardado en SAFE, encima lo leído del archivo y al final lo corregido a mano. */
export function valoresDelMes(mes: MesImportado, ediciones: Valores, ponerCeros: boolean, requeridos: string[]): Valores {
  const valores: Valores = { ...mes.valores_guardados, ...mes.valores, ...ediciones }
  if (ponerCeros) for (const codigo of requeridos) if (vacio(valores[codigo])) valores[codigo] = '0'
  return valores
}

export type EstadoMes = {
  listo: boolean
  /** No se puede guardar ni como borrador. */
  bloqueado: boolean
  motivos: string[]
  avisos: string[]
  faltantes: string[]
  diferencia: number | null
  utilidad: number | null
}

export function estadoDelMes(
  mes: MesImportado,
  valores: Valores,
  requeridos: string[],
  cuentasPendientes: number,
): EstadoMes {
  const motivos: string[] = []
  const avisos: string[] = []
  const faltantes = requeridos.filter((codigo) => vacio(valores[codigo]))
  const completo = (codigos: string[]) => codigos.every((codigo) => !faltantes.includes(codigo))
  const diferencia = completo(ACTIVO) && completo(PASIVO_PATRIMONIO)
    ? (sumar(valores, ACTIVO) - sumar(valores, PASIVO_PATRIMONIO)) / 100
    : null
  const utilidad = completo([...INGRESOS, ...EGRESOS])
    ? (sumar(valores, INGRESOS) - sumar(valores, EGRESOS)) / 100
    : null

  const bloqueado = mes.meses_previos_faltantes.length > 0
  if (bloqueado) {
    const meses = mes.meses_previos_faltantes.slice(0, 3).map(formatPeriodo).join(', ')
    const resto = mes.meses_previos_faltantes.length - 3
    motivos.push(`Para separar este mes del acumulado faltan ${meses}${resto > 0 ? ` y ${resto} más` : ''}`)
  }
  if (cuentasPendientes > 0) motivos.push(cuentasPendientes === 1 ? '1 cuenta por asignar' : `${cuentasPendientes} cuentas por asignar`)
  if (!bloqueado && faltantes.length > 0) motivos.push(faltantes.length === 1 ? `Falta ${nombreRubro(faltantes[0]!)}` : `Faltan ${faltantes.length} rubros`)
  if (diferencia !== null && Math.abs(diferencia) > BALANCE_TOLERANCE_USD) motivos.push('El balance no cuadra')
  const negativos = TODOS.filter((rubro) => rubro.noNegativo && centavos(valores[rubro.codigo]) < 0)
  if (negativos.length > 0) motivos.push(`${negativos[0]!.nombre} no puede ser negativo`)
  if (!mes.cerrado) motivos.push('El mes todavía no termina')

  if (mes.utilidad_archivo !== null && mes.utilidad_leida !== null
    && Math.abs(centavos(mes.utilidad_archivo) - centavos(mes.utilidad_leida)) > BALANCE_TOLERANCE_USD * 100) {
    avisos.push('La utilidad del archivo no coincide con la suma de sus cuentas')
  }
  if (diferencia !== null && Math.abs(diferencia) > BALANCE_TOLERANCE_USD && mes.utilidad_leida !== null
    && Math.abs(diferencia * 100 - centavos(mes.utilidad_leida)) <= BALANCE_TOLERANCE_USD * 100) {
    avisos.push('La diferencia es igual a la utilidad: súmala a «Resultados acumulados»')
  }
  return { listo: motivos.length === 0, bloqueado, motivos, avisos, faltantes, diferencia, utilidad }
}
