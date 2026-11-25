import type { SerieColor } from '../types'

export type LegendItem = { id: string; nombre: string; color: SerieColor }

const SWATCH: Record<SerieColor, string> = {
  'series-1': 'bg-series-1',
  'series-2': 'bg-series-2',
  'series-3': 'bg-series-3',
}

/**
 * Leyenda de series (dueña: Persona A). Obligatoria con 2 series o más;
 * con una sola serie el título ya la nombra. El texto va en tinta, nunca en el color de la serie.
 */
export function Legend({ items }: { items: LegendItem[] }) {
  if (items.length < 2) return null
  return (
    <ul aria-label="Leyenda" className="flex flex-wrap gap-x-4 gap-y-1.5">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-1.5 text-[13px] text-ink-700">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${SWATCH[item.color]}`} />
          {item.nombre}
        </li>
      ))}
    </ul>
  )
}
