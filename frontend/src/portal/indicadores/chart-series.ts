export const HISTORICAL_CHART_WIDTH = 560
export const HISTORICAL_CHART_HEIGHT = 200

export function buildTimeSeriesSegments(
  values: (number | null)[],
  max: number,
  totalCount = values.length,
): string[] {
  if (max <= 0 || totalCount < 2) return []
  const lastIndex = totalCount - 1
  const segments: string[] = []
  let segment: string[] = []

  const flush = () => {
    if (segment.length >= 2) segments.push(segment.join(' '))
    segment = []
  }

  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      flush()
      return
    }
    const x = (index / lastIndex) * HISTORICAL_CHART_WIDTH
    const y = HISTORICAL_CHART_HEIGHT - (value / max) * HISTORICAL_CHART_HEIGHT
    segment.push(`${x.toFixed(1)},${y.toFixed(1)}`)
  })
  flush()
  return segments
}
