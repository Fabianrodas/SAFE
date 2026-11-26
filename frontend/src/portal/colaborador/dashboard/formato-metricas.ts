import type { CollaboratorDashboardMetric } from '@/api/public'

const entero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 })
const decimal1 = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 })

/** Valor legible de una métrica del colaborador: "2", "3 h", "8 días", "100 %". */
export function formatMetrica(clave: CollaboratorDashboardMetric['clave'], valor: number): string {
  switch (clave) {
    case 'SERVICIOS':
      return entero.format(valor)
    case 'HORAS':
      return `${decimal1.format(valor)} h`
    case 'TIEMPO_RESPUESTA': {
      // El backend lo entrega en horas; más de dos días se lee mejor en días.
      if (valor >= 48) {
        const dias = valor / 24
        return `${decimal1.format(dias)} ${Math.round(dias) === 1 ? 'día' : 'días'}`
      }
      return `${decimal1.format(valor)} h`
    }
    case 'TASA_ACEPTACION':
      return `${decimal1.format(valor)} %`
  }
}

/** Variación porcentual con signo y coma decimal: "+100 %", "−38,5 %". */
export function formatVariacion(variacion: number): string {
  const signo = variacion > 0 ? '+' : variacion < 0 ? '−' : ''
  return `${signo}${decimal1.format(Math.abs(variacion))} %`
}

/** true si el cambio es bueno para el colaborador; null si no cambió. */
export function variacionFavorable(metrica: CollaboratorDashboardMetric): boolean | null {
  if (metrica.variacion === null || metrica.variacion === 0) return null
  return (metrica.variacion > 0) !== metrica.menor_es_mejor
}

export const MODALIDAD_LEGIBLE: Record<'VIRTUAL' | 'PRESENCIAL' | 'AMBAS', string> = {
  VIRTUAL: 'Virtual',
  PRESENCIAL: 'Presencial',
  AMBAS: 'Virtual y presencial',
}
