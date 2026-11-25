import { describe, expect, it } from 'vitest'
import type { PaymentHistoryRecord } from '@/api/public'
import { limiteDe, pagosPorMes, simulacionesDelMes } from './uso-model'

const pago = (estado: PaymentHistoryRecord['estado'], fecha: string, monto: string) =>
  ({ estado, fecha_intento: fecha, fecha_confirmacion: null, monto }) as PaymentHistoryRecord

describe('uso del plan', () => {
  it('suma solo pagos aprobados por mes, en orden', () => {
    const r = pagosPorMes([
      pago('APROBADO', '2026-10-03T10:00:00Z', '29.00'),
      pago('RECHAZADO', '2026-10-04T10:00:00Z', '29.00'),
      pago('APROBADO', '2026-09-03T10:00:00Z', '29.00'),
      pago('APROBADO', '2026-10-20T10:00:00Z', '10.50'),
    ])
    expect(r).toEqual({ periodos: ['2026-09-01', '2026-10-01'], montos: [29, 39.5] })
  })

  it('cuenta simulaciones del mes y trata 999 como ilimitado', () => {
    expect(simulacionesDelMes(['2026-11-02T00:00:00Z', '2026-10-30T00:00:00Z'], new Date(2026, 10, 25))).toBe(1)
    expect(limiteDe(999)).toBeNull()
    expect(limiteDe(3)).toBe(3)
    expect(limiteDe(undefined)).toBeUndefined()
  })
})
