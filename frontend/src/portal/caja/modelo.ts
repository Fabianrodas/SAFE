import type { CashFlowResponse, CashMovementItem } from '@/api/public'

export function fechaHoyEcuador(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '00'
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function fechaVisible(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)))
}

export function formatUsd(value: string | number): string {
  const amount = typeof value === 'number' ? value : Number(value)
  return new Intl.NumberFormat('es-EC', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)
}

export function labelEstado(state: CashMovementItem['estado']): string {
  const labels: Record<CashMovementItem['estado'], string> = {
    PROGRAMADO: 'Programado', PARCIAL: 'Parcial', EJECUTADO: 'Ejecutado',
    VENCIDO: 'Vencido', CANCELADO: 'Cancelado',
  }
  return labels[state]
}

export function cashFlowTourExample(): CashFlowResponse {
  const today = fechaHoyEcuador()
  const future = (days: number) => {
    const value = new Date(`${today}T12:00:00-05:00`)
    value.setDate(value.getDate() + days)
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(value)
  }
  let balance = 1000
  const projection = Array.from({ length: 31 }, (_, day) => {
    const date = future(day)
    if (day === 5) balance += 500
    if (day === 6) balance -= 400
    if (day === 7) balance -= 200
    return { fecha: date, saldo_cierre: balance.toFixed(2) }
  })
  return {
    empresa_id: 'tour-company', fecha_corte: today, fecha_fin_proyeccion: future(30), moneda: 'USD',
    saldo_inicial: { monto: '1000.00', moneda: 'USD', fecha_corte: today, revision: 1, historial: [] },
    saldo_real: '1000.00', saldo_proyectado_30_dias: '900.00', proyeccion: projection,
    movimientos: [
      { movimiento_id: 'tour-income', tipo: 'COBRO', concepto: 'Factura por cobrar', monto: '500.00', moneda: 'USD', fecha_prevista: future(5), fecha_efectiva: null, monto_ejecutado: '0.00', monto_pendiente: '500.00', estado: 'PROGRAMADO', origen: 'MANUAL', revision: null, obligacion: null, historial: [], ejecuciones: [] },
      { movimiento_id: 'tour-supplier', tipo: 'PAGO', concepto: 'Pago a proveedor', monto: '400.00', moneda: 'USD', fecha_prevista: future(6), fecha_efectiva: null, monto_ejecutado: '0.00', monto_pendiente: '400.00', estado: 'PROGRAMADO', origen: 'MANUAL', revision: null, obligacion: null, historial: [], ejecuciones: [] },
      { movimiento_id: 'tour-tax', tipo: 'PAGO', concepto: 'Impuesto estimado', monto: '200.00', moneda: 'USD', fecha_prevista: future(7), fecha_efectiva: null, monto_ejecutado: '0.00', monto_pendiente: '200.00', estado: 'PROGRAMADO', origen: 'OBLIGACION', revision: null, obligacion: { obligacion_empresa_id: 'tour-tax', codigo: 'TAX_ESTIMADO', nombre: 'Impuesto estimado', estado_monto: 'ESTIMADO', traza_monto: { fuente: 'Ejemplo de recorrido' } }, historial: [], ejecuciones: [] },
    ],
    obligaciones_sin_monto: [{ obligacion_empresa_id: 'tour-unknown-tax', codigo: 'TAX_PENDIENTE', nombre: 'Impuesto pendiente de estimar', fecha_limite: future(12), estado_monto: 'SIN_DATOS_PARA_ESTIMAR', traza_monto: null }],
  }
}
