import { describe, expect, it } from 'vitest'
import { fechaHoyColaborador } from './fecha-hoy'

describe('fechaHoyColaborador', () => {
  it('uses Ecuador local date across UTC midnight', () => {
    expect(fechaHoyColaborador(new Date('2026-10-02T04:30:00Z'))).toBe('2026-10-01')
  })
})
