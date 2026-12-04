import { describe, expect, it } from 'vitest'
import { semaforoDe } from './viz-model'

describe('semaforoDe', () => {
  it('keeps a measured zero as a calculated value', () => {
    expect(semaforoDe('0', 'VERDE', 'CALCULADO')).toBe('VERDE')
  })

  it('distinguishes an uninterpretable result from a missing value', () => {
    expect(semaforoDe(null, 'NO_DISPONIBLE', 'NO_INTERPRETABLE')).toBe('NO_INTERPRETABLE')
    expect(semaforoDe(null, 'NO_DISPONIBLE', 'SIN_DATO')).toBe('NO_DISPONIBLE')
  })
})
