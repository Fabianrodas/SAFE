// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { BulletIndicatorProps } from '../types'
import { StubViz } from '../core/StubViz'

export function BulletIndicator(_props: BulletIndicatorProps) {
  return <StubViz nombre="BulletIndicator" dueno="Persona B" alto={72} />
}
