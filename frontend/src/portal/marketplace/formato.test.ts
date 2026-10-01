import { describe, expect, it } from 'vitest'
import { formatDuracion } from './formato'

describe('formatDuracion', () => {
  it('does not present a missing backend duration as a zero-minute service', () => {
    expect(formatDuracion(0)).toBe('Duración por confirmar')
  })
})
