import { Link } from 'react-router-dom'
import { CalendarClock, CircleCheck, Clock3, OctagonAlert } from 'lucide-react'
import { formatValor, Reveal } from '@/portal/viz'
import type { ObligacionVista } from './modelo'

const ESTILO = {
  VENCIDA: { icono: OctagonAlert, punto: 'bg-danger-soft text-destructive', chip: 'bg-danger-soft text-destructive' },
  PROXIMA: { icono: Clock3, punto: 'bg-amber-soft text-amber-deep', chip: 'bg-amber-soft text-amber-deep' },
  PENDIENTE: { icono: CalendarClock, punto: 'bg-surface text-ink-700', chip: 'bg-surface text-ink-700' },
  CUMPLIDA: { icono: CircleCheck, punto: 'bg-emerald-soft text-emerald-deep', chip: 'bg-emerald-soft text-emerald-deep' },
} as const

function plazo(dias: number): string {
  if (dias === 0) return 'Vence hoy'
  if (dias < 0) return `Venció hace ${formatValor(-dias, 'DIAS')}`
  return `Vence en ${formatValor(dias, 'DIAS')}`
}

/**
 * Obligaciones ordenadas por urgencia: la vencida arriba, con su plazo en palabras.
 * Reemplazo provisional de `ObligacionesTimeline` (Persona C) hasta que esté listo.
 */
export function ObligacionesPanel({ obligaciones }: { obligaciones: ObligacionVista[] }) {
  const vencidas = obligaciones.filter((o) => o.estado === 'VENCIDA').length
  const proximas = obligaciones.filter((o) => o.estado === 'PROXIMA').length

  return (
    <section aria-labelledby="obligaciones-dashboard-titulo" className="flex flex-col gap-4 rounded-xl border border-line bg-card p-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 id="obligaciones-dashboard-titulo" className="text-[16px] font-semibold text-ink-900">Obligaciones</h2>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {obligaciones.length === 0
              ? 'Sin vencimientos registrados'
              : [vencidas > 0 && `${vencidas} vencida${vencidas > 1 ? 's' : ''}`, proximas > 0 && `${proximas} próxima${proximas > 1 ? 's' : ''}`]
                  .filter(Boolean)
                  .join(' · ') || 'Todo al día'}
          </p>
        </div>
        <Link to="/app/obligaciones" className="rounded-md px-1 text-[13px] font-semibold text-navy-500 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
          Ver todas
        </Link>
      </header>

      {obligaciones.length === 0 ? (
        <p role="status" className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[14px] text-ink-500">
          No hay obligaciones vigentes registradas.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {obligaciones.map((o, i) => {
            const estilo = ESTILO[o.estado]
            const Icono = estilo.icono
            return (
              <Reveal as="li" key={o.id} orden={i}>
                <div className="flex items-center gap-3 rounded-lg border border-line/70 p-3">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${estilo.punto}`}>
                    <Icono className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-ink-900">{o.nombre}</p>
                    <p className="text-[12px] text-ink-500">Periodo {o.periodo} · vence el {o.vence}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="num text-[14px] font-semibold text-ink-900">{formatValor(o.monto, 'MONEDA')}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${estilo.chip}`}>{plazo(o.dias)}</span>
                  </div>
                </div>
              </Reveal>
            )
          })}
        </ul>
      )}
    </section>
  )
}
