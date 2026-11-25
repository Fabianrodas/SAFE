// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { SparklineProps } from '../types'
import { StubViz } from '../core/StubViz'

export function Sparkline(_props: SparklineProps) {
  return <StubViz nombre="Sparkline" dueno="Persona A" alto={32} />
}
