import type { UnidadValor } from '../types'
import { capitalizar, formatMesLargo, formatValor } from '../format'

/**
 * Tabla equivalente a un gráfico de series por periodo (dueña: Persona A).
 * Es la alternativa accesible que exige dataviz: ningún valor solo en el tooltip.
 */
export function ChartDataTable({
  caption,
  periodos,
  series,
  unidad,
}: {
  caption: string
  periodos: string[]
  series: { id: string; nombre: string; valores: (number | null)[] }[]
  unidad: UnidadValor
}) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-left text-ink-500">
          <th scope="col" className="py-2 pr-4 font-medium">Periodo</th>
          {series.map((s) => (
            <th key={s.id} scope="col" className="py-2 pl-4 text-right font-medium">{s.nombre}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {periodos.map((periodo, i) => (
          <tr key={periodo} className="border-t border-line/70">
            <th scope="row" className="py-2 pr-4 text-left font-medium text-ink-900">{capitalizar(formatMesLargo(periodo))}</th>
            {series.map((s) => (
              <td key={s.id} className="num py-2 pl-4 text-right text-ink-900">{formatValor(s.valores[i] ?? null, unidad)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
