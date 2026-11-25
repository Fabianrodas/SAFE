// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { TrendChartProps } from '../types'
import { StubViz } from '../core/StubViz'

export function TrendChart(_props: TrendChartProps) {
  return <StubViz nombre="TrendChart" dueno="Persona A" alto={320} />
}
