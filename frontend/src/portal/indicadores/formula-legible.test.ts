import { describe, expect, it } from 'vitest'
import { formulaLegible } from './formula-legible'

describe('formulaLegible', () => {
  it.each([
    ['PASIVO_CORRIENTE / PASIVO_TOTAL', 'Pasivo corriente ÷ Pasivo total'],
    ['(ACTIVO_CORRIENTE - INVENTARIOS) / PASIVO_CORRIENTE', '(Activo corriente − Inventarios) ÷ Pasivo corriente'],
    ['CUENTAS_COBRAR * 30 / INGRESOS_OPERACIONALES', 'Cuentas por cobrar × 30 ÷ Ingresos operacionales'],
    ['(GASTOS_ADMINISTRACION + GASTOS_VENTAS) / INGRESOS_OPERACIONALES', '(Gastos de administración + Gastos de ventas) ÷ Ingresos operacionales'],
  ])('traduce %s', (formula, esperado) => {
    expect(formulaLegible(formula)).toBe(esperado)
  })

  it('limpia rubros nuevos y respeta textos ya legibles', () => {
    expect(formulaLegible('RUBRO_NUEVO/10')).toBe('Rubro nuevo ÷ 10')
    expect(formulaLegible('')).toBe('')
    expect(formulaLegible(undefined)).toBe('')
  })
})
