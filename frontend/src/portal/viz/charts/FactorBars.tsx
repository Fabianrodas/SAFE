// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { FactorBarsProps } from '../types'
import { StubViz } from '../core/StubViz'

export function FactorBars(_props: FactorBarsProps) {
  return <StubViz nombre="FactorBars" dueno="Persona B" alto={180} />
}
