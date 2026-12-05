import type { ObligacionEmpresa } from '@/portal/types'
import { formatValor } from '@/portal/viz'

export function montoConfirmado(obligacion: ObligacionEmpresa): number | undefined {
  if (obligacion.estadoMonto === 'ESTIMADO') return obligacion.montoEstimado
  if (obligacion.estadoMonto === 'CERO_COMPROBADO') return obligacion.montoEstimado ?? 0
  if (obligacion.estadoMonto) return undefined
  return obligacion.montoEstimado
}

export function etiquetaMonto(obligacion: ObligacionEmpresa, permiteEstimacion = true): string {
  switch (obligacion.estadoMonto) {
    case 'NO_APLICA':
      return 'No aplica'
    case 'SIN_DATOS_PARA_ESTIMAR':
      return 'Sin datos para estimar'
    case 'PENDIENTE_REVISION':
      return 'Pendiente de revisión'
    case 'CERO_COMPROBADO':
      return formatValor(0, 'MONEDA', { centavos: true })
    case 'ESTIMADO':
      return formatValor(obligacion.montoEstimado, 'MONEDA', { centavos: true })
    default:
      if (obligacion.montoEstimado !== undefined) {
        return formatValor(obligacion.montoEstimado, 'MONEDA', { centavos: true })
      }
      return permiteEstimacion ? 'Sin datos para estimar' : 'No aplica'
  }
}

export function resumirMontos(obligaciones: ObligacionEmpresa[]) {
  const aplicables = obligaciones.filter(
    (item) => item.estadoPersistido !== 'NO_APLICA' && item.estadoMonto !== 'NO_APLICA',
  )
  const montos = aplicables.map(montoConfirmado).filter((value): value is number => value !== undefined)
  return {
    cantidad: aplicables.length,
    confirmados: montos.length,
    sinMonto: aplicables.length - montos.length,
    subtotal: montos.reduce((total, value) => total + value, 0),
  }
}

export function formatoMonto(valor: number): string {
  return formatValor(valor, 'MONEDA', { centavos: true })
}
