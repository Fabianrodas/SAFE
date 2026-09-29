import { describe, expect, it } from 'vitest'
import { buildTimeSeriesSegments } from './chart-series'

describe('buildTimeSeriesSegments', () => {
  it('keeps missing periods as gaps without shifting later points', () => {
    expect(buildTimeSeriesSegments([null, 2, 4], 4, 3)).toEqual(['280.0,100.0 560.0,0.0'])
    expect(buildTimeSeriesSegments([2, null, 4], 4, 3)).toEqual([])
  })

  it('splits a series around a missing result', () => {
    expect(buildTimeSeriesSegments([1, 2, null, 3, 4], 4, 5)).toEqual([
      '0.0,150.0 140.0,100.0',
      '420.0,50.0 560.0,0.0',
    ])
  })
})
