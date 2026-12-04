import { describe, expect, it } from 'vitest'
import { formatUSD, periodoEsElegible, periodoEstaCerrado, ultimoMesCerrado } from './formato'

describe('formatUSD', () => {
  it('formats positive and zero values with the locale currency format', () => {
    expect(formatUSD(7355)).toBe('$7.355')
    expect(formatUSD(0)).toBe('$0')
  })

  it('places a negative sign before the currency symbol', () => {
    expect(formatUSD(-7355)).toBe('-$7.355')
  })
})

describe('periodos financieros cerrados en Ecuador', () => {
  it('mantiene abierto noviembre hasta la medianoche de Ecuador del 1 de diciembre', () => {
    expect(ultimoMesCerrado(new Date('2026-12-01T04:59:59.000Z'))).toBe('2026-10-01')
    expect(ultimoMesCerrado(new Date('2026-12-01T05:00:00.000Z'))).toBe('2026-11-01')
  })

  it('retrocede al año anterior al comienzo de enero y acepta ambos formatos de periodo', () => {
    expect(ultimoMesCerrado(new Date('2027-01-01T05:00:00.000Z'))).toBe('2026-12-01')
    const ahora = new Date('2027-01-15T17:00:00.000Z')
    expect(periodoEstaCerrado('2026-12-01', ahora)).toBe(true)
    expect(periodoEstaCerrado('2027-01', ahora)).toBe(false)
    expect(periodoEstaCerrado('2027-13', ahora)).toBe(false)
    expect(periodoEsElegible('2027-01-01', false, ahora)).toBe(false)
    expect(periodoEsElegible('2027-01-01', undefined, ahora)).toBe(false)
  })
})
