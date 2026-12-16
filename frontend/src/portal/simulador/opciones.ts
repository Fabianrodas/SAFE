import type { CompanySimulation } from '@/api/simulations'
import { capitalizar, formatMesLargo } from '@/portal/viz'

export type Opcion = { valor: string; etiqueta: string }

/** Entradas que el servidor guarda como 0/1 y la empresa elige por su nombre. */
const FIJAS: Record<string, Opcion[]> = {
  aporteAsumidoEmpresa: [
    { valor: '0', etiqueta: 'Se descuenta al colaborador' },
    { valor: '1', etiqueta: 'Lo asume la empresa' },
  ],
  decimosAcumulados: [
    { valor: '0', etiqueta: 'Cada mes' },
    { valor: '1', etiqueta: 'Acumulados' },
  ],
  reparteUtilidades: [
    { valor: '0', etiqueta: 'No' },
    { valor: '1', etiqueta: 'Sí' },
  ],
}

/** Meses de ingreso posibles, contados desde el mes actual en Ecuador igual que en el servidor. */
function mesesDeIngreso(hoy: Date): Opcion[] {
  const [anio, mes] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit' })
    .format(hoy)
    .split('-')
    .map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const fecha = new Date(Date.UTC(anio, mes + i, 1))
    return { valor: String(i + 1), etiqueta: capitalizar(formatMesLargo(fecha.toISOString().slice(0, 10))) }
  })
}

/** Opciones de una variable, o null si se escribe como número. */
export function opcionesDe(codigo: string, hoy: Date = new Date()): Opcion[] | null {
  return codigo === 'inicioEnMeses' ? mesesDeIngreso(hoy) : FIJAS[codigo] ?? null
}

/** Nombre de la opción guardada en una simulación, o null si el valor es un número normal. */
export function etiquetaGuardada(codigo: string, valor: string | number, simulacion: CompanySimulation): string | null {
  if (codigo === 'inicioEnMeses') {
    return simulacion.detalle_mensual ? capitalizar(formatMesLargo(simulacion.detalle_mensual.inicio)) : null
  }
  return FIJAS[codigo]?.find((opcion) => Number(opcion.valor) === Number(valor))?.etiqueta ?? null
}
