// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { RangeTabsProps } from '../types'
import { StubViz } from '../core/StubViz'

export function RangeTabs<T extends string = string>(_props: RangeTabsProps<T>) {
  return <StubViz nombre="RangeTabs" dueno="Persona C" alto={36} />
}
