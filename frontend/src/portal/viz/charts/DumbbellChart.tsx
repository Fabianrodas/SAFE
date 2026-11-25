// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { DumbbellChartProps } from '../types'
import { StubViz } from '../core/StubViz'

export function DumbbellChart(_props: DumbbellChartProps) {
  return <StubViz nombre="DumbbellChart" dueno="Persona B" alto={280} />
}
