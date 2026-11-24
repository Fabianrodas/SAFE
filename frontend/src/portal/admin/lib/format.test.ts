import { describe, expect, it } from 'vitest'
import { formatDate } from './format'

describe('formatDate', () => {
  it('preserves database dates without shifting them across time zones', () => {
    expect(formatDate('2026-11-24')).toBe('24 nov 2026')
  })

  it('formats timestamps in the user time zone', () => {
    expect(formatDate('2026-11-24T00:00:00Z')).toBe('23 nov 2026')
  })
})
