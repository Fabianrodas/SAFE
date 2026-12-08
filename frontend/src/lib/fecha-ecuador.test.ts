import { describe, expect, it } from 'vitest'
import { hoyEcuador } from './fecha-ecuador'

describe('hoyEcuador', () => {
  it('uses Ecuador local date across UTC midnight', () => {
    expect(hoyEcuador(new Date('2026-10-02T04:30:00Z'))).toBe('2026-10-01')
    expect(hoyEcuador(new Date('2026-10-02T05:00:00Z'))).toBe('2026-10-02')
  })
})
