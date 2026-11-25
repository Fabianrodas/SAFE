// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { UsageMeterProps } from '../types'
import { StubViz } from '../core/StubViz'

export function UsageMeter(_props: UsageMeterProps) {
  return <StubViz nombre="UsageMeter" dueno="Persona C" alto={56} />
}
