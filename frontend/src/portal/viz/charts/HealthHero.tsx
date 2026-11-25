// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { HealthHeroProps } from '../types'
import { StubViz } from '../core/StubViz'

export function HealthHero(_props: HealthHeroProps) {
  return <StubViz nombre="HealthHero" dueno="Persona A" alto={200} />
}
