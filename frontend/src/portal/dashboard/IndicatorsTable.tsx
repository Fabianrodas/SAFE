import { TrendingDown, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Indicador } from '@/portal/types'
import { TONE_BADGE_CLASSES } from '@/portal/tone'
import { Badge } from '@/portal/components/Badge'

export function IndicatorsTable({ indicadores }: { indicadores: Indicador[] }) {
  return (
    <section className="overflow-x-auto rounded-xl border border-line bg-card">
      <div className="flex items-center justify-between gap-2.5 border-b border-line/70 px-4.5 py-3.5">
        <h2 className="text-[17px] font-semibold">Indicadores clave</h2>
        <Link to="/app/indicadores" className="rounded text-[13px] font-semibold text-navy-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-navy-100">Ver todos</Link>
      </div>
      <table className="w-full min-w-[430px] border-collapse text-[13px]">
        <thead>
          <tr className="text-left text-ink-500">
            <th scope="col" className="px-4.5 py-2.5 text-[11.5px] font-semibold uppercase tracking-wide">
              Indicador
            </th>
            <th scope="col" className="px-2 py-2.5 text-right text-[11.5px] font-semibold uppercase tracking-wide">
              Valor
            </th>
            <th scope="col" className="px-2 py-2.5 text-[11.5px] font-semibold uppercase tracking-wide">
              Unidad
            </th>
            <th scope="col" className="px-2 py-2.5 text-center text-[11.5px] font-semibold uppercase tracking-wide">
              Tend.
            </th>
            <th scope="col" className="px-4.5 py-2.5 text-right text-[11.5px] font-semibold uppercase tracking-wide">
              Estado
            </th>
          </tr>
        </thead>
        <tbody>
          {indicadores.length === 0 ? (
            <tr className="border-t border-line/70">
              <td colSpan={5} className="px-4.5 py-8 text-center text-sm text-ink-500">
                No hay indicadores guardados para mostrar.
              </td>
            </tr>
          ) : indicadores.map((ind) => (
            <tr key={ind.id} className="border-t border-line/70">
              <td className="px-4.5 py-2.5 font-medium">{ind.nombre}</td>
              <td className="num px-2 py-2.5 text-right font-semibold">{ind.valor}</td>
              <td className="px-2 py-2.5 text-[12.5px] text-ink-500">{ind.unidad}</td>
              <td className="px-2 py-2.5 text-center">
                {ind.tendencia === 'up' ? (
                  <TrendingUp className="inline h-[15px] w-[15px] text-emerald-deep" aria-label="Tendencia al alza" />
                ) : ind.tendencia === 'down' ? (
                  <TrendingDown className="inline h-[15px] w-[15px] text-destructive" aria-label="Tendencia a la baja" />
                ) : (
                  <span aria-label="Sin periodo comparativo" className="text-ink-500">—</span>
                )}
              </td>
              <td className="px-4.5 py-2.5 text-right">
                <Badge className={TONE_BADGE_CLASSES[ind.tono]}>
                  {ind.estado}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
