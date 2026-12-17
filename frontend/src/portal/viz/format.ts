/**
 * Formato único de valores para toda la capa de visualización (dueña: Persona A).
 * Locale es-EC: punto de miles, coma decimal. Nunca mostrar códigos crudos
 * ("DIAS") ni decimales de base de datos ("3.109890").
 */
import type { Delta, PeriodoISO, UnidadValor } from './types'

const LOCALE = 'es-EC'
const SIN_DATO = '—'

const moneda = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
const monedaConCentavos = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const decimal1 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const decimal2 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const numero = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 })
const entero = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })

function esNumero(valor: number | null | undefined): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor)
}

function signo(valor: number): string {
  if (valor > 0) return '+'
  if (valor < 0) return '−'
  return ''
}

function formatMoneda(valor: number, centavos: boolean): string {
  const abs = Math.abs(valor)
  const cuerpo = centavos && !Number.isInteger(abs) ? monedaConCentavos.format(abs) : moneda.format(abs)
  return `${valor < 0 ? '−' : ''}$${cuerpo}`
}

/**
 * Valor completo para tarjetas, tooltips y tablas.
 * PORCENTAJE llega como fracción (0.397 → "39,7 %").
 */
export function formatValor(
  valor: number | null | undefined,
  unidad: UnidadValor,
  opciones: { centavos?: boolean } = {},
): string {
  if (!esNumero(valor)) return SIN_DATO
  switch (unidad) {
    case 'MONEDA':
      return formatMoneda(valor, opciones.centavos ?? false)
    case 'PORCENTAJE':
      return `${decimal1.format(valor * 100)} %`
    case 'VECES':
      return `${decimal2.format(valor)} veces`
    case 'DIAS': {
      const dias = Math.round(valor)
      return `${entero.format(dias)} ${Math.abs(dias) === 1 ? 'día' : 'días'}`
    }
    case 'NUMERO':
      return numero.format(valor)
  }
}

/** Valor corto para ejes y etiquetas directas: "$52 mil", "40 %", "3,1x", "62 d". */
export function formatEje(valor: number, unidad: UnidadValor): string {
  if (!Number.isFinite(valor)) return ''
  switch (unidad) {
    case 'MONEDA': {
      const abs = Math.abs(valor)
      const prefijo = valor < 0 ? '−$' : '$'
      if (abs >= 1_000_000) return `${prefijo}${decimal1.format(abs / 1_000_000).replace(/,0$/, '')} M`
      if (abs >= 1_000) return `${prefijo}${entero.format(abs / 1_000)} mil`
      return `${prefijo}${entero.format(abs)}`
    }
    case 'PORCENTAJE':
      return `${entero.format(valor * 100)} %`
    case 'VECES':
      return `${decimal1.format(valor)}x`
    case 'DIAS':
      return `${entero.format(valor)} d`
    case 'NUMERO':
      return numero.format(valor)
  }
}

/** Valor del cambio redondeado a la precisión con la que se muestra. */
function redondearDelta(valor: number, unidad: UnidadValor): number {
  switch (unidad) {
    case 'MONEDA':
    case 'DIAS':
      return Math.round(valor)
    case 'PORCENTAJE':
      return Math.round(valor * 1000) / 1000
    case 'VECES':
    case 'NUMERO':
      return Math.round(valor * 100) / 100
  }
}

/**
 * Cambio contra el periodo de referencia: "+1,2 pp", "−0,03 veces", "+$600", "+4 días".
 * El signo sale del valor ya redondeado: un cambio que se muestra como cero no lleva signo.
 */
export function formatDelta(delta: Pick<Delta, 'valor'>, unidad: UnidadValor): string {
  if (!Number.isFinite(delta.valor)) return SIN_DATO
  const valor = redondearDelta(delta.valor, unidad)
  const abs = Math.abs(valor)
  const s = signo(valor)
  switch (unidad) {
    case 'MONEDA':
      return `${s}$${moneda.format(abs)}`
    case 'PORCENTAJE':
      return `${s}${decimal1.format(abs * 100)} pp`
    case 'VECES':
      return `${s}${decimal2.format(abs)} veces`
    case 'DIAS':
      return `${s}${entero.format(abs)} ${abs === 1 ? 'día' : 'días'}`
    case 'NUMERO':
      return `${s}${numero.format(abs)}`
  }
}

/** Cambio relativo con signo: 0.082 → "+8,2 %". */
export function formatCambio(fraccion: number): string {
  const valor = Math.round(fraccion * 1000) / 1000
  return `${signo(valor)}${decimal1.format(Math.abs(valor) * 100)} %`
}

const mesCorto = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' })
const mesLargo = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' })

function fechaUTC(periodo: PeriodoISO): Date | null {
  const [anio, mes, dia = '1'] = periodo.split('-')
  const fecha = new Date(Date.UTC(Number(anio), Number(mes) - 1, Number(dia)))
  return Number.isNaN(fecha.getTime()) ? null : fecha
}

/** "oct" para ejes. */
export function formatMesCorto(periodo: PeriodoISO): string {
  const fecha = fechaUTC(periodo)
  return fecha ? mesCorto.format(fecha).replace('.', '') : periodo
}

/** "octubre de 2026" para tooltips y títulos. */
export function formatMesLargo(periodo: PeriodoISO): string {
  const fecha = fechaUTC(periodo)
  return fecha ? mesLargo.format(fecha) : periodo
}

/** Primera letra en mayúscula ("octubre de 2026" → "Octubre de 2026"); CSS `capitalize` afectaría cada palabra. */
export function capitalizar(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase('es-EC') + texto.slice(1)
}
