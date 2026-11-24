import { describe, expect, it } from 'vitest'
import { formatUSD } from './formato'

describe('formatUSD', () => {
  it('formats positive and zero values with the locale currency format', () => {
    expect(formatUSD(7355)).toBe('$7.355')
    expect(formatUSD(0)).toBe('$0')
  })

  it('places a negative sign before the currency symbol', () => {
    expect(formatUSD(-7355)).toBe('-$7.355')
  })
})
