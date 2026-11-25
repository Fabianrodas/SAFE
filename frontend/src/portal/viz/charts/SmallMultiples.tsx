// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { SmallMultiplesProps } from '../types'
import { StubViz } from '../core/StubViz'

export function SmallMultiples(_props: SmallMultiplesProps) {
  return <StubViz nombre="SmallMultiples" dueno="Persona B" alto={240} />
}
