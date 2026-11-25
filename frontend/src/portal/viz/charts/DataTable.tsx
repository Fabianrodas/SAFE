// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import type { DataTableProps } from '../types'
import { StubViz } from '../core/StubViz'

export function DataTable<T>(_props: DataTableProps<T>) {
  return <StubViz nombre="DataTable" dueno="Persona B" alto={240} />
}
