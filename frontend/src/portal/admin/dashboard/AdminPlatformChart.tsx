import { useEffect, useRef } from 'react'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import type { AdminDashboardMetrics } from '@/api/public'

const numero = new Intl.NumberFormat('es-EC')

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return month
  return new Intl.DateTimeFormat('es-EC', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, monthNumber - 1, 1)))
    .replace(/\./g, '')
}

/** Barras agrupadas por mes: registros (azul) y suscripciones (verde) de los últimos 12 meses. */
export function AdminPlatformChart({ monthly }: { monthly: AdminDashboardMetrics['monthly'] }) {
  const max = Math.max(0, ...monthly.flatMap((item) => [item.registrations, item.subscriptions]))
  const totalRegistros = monthly.reduce((suma, item) => suma + item.registrations, 0)
  const totalSuscripciones = monthly.reduce((suma, item) => suma + item.subscriptions, 0)
  const ultimo = monthly.length - 1
  const desplazable = useRef<HTMLDivElement>(null)

  // En pantallas angostas el gráfico se desplaza: arranca mostrando el mes más reciente.
  useEffect(() => {
    const el = desplazable.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [monthly])

  return (
    <AdminCard className="mt-5 min-w-0 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink-900">Resumen de la plataforma</h2>
          <p className="mt-0.5 text-[13px] text-ink-500">Registros y suscripciones de los últimos 12 meses.</p>
        </div>
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-series-1" />
            <dt className="text-ink-700">Registros</dt>
            <dd className="num whitespace-nowrap font-semibold text-ink-900">{`${numero.format(totalRegistros)} en el año`}</dd>
          </div>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-emerald-brand" />
            <dt className="text-ink-700">Suscripciones</dt>
            <dd className="num whitespace-nowrap font-semibold text-ink-900">{`${numero.format(totalSuscripciones)} en el año`}</dd>
          </div>
        </dl>
      </div>

      <div className="relative mt-4">
        {/* Líneas guía de fondo: dan escala sin cifras sueltas que compitan con los KPIs. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 flex h-40 flex-col justify-between">
          {[0, 1, 2, 3].map((n) => <span key={n} className="border-t border-dashed border-line" />)}
        </div>
        <div ref={desplazable} className="relative flex h-48 min-w-0 items-end gap-2 overflow-x-auto pb-6 sm:gap-3" aria-label="Registros y suscripciones por mes">
          {monthly.map((item, index) => (
            <div className="group flex min-w-14 flex-1 flex-col items-center gap-2" key={item.month}>
              <div className="flex h-40 items-end gap-1">
                <span
                  title={`${item.registrations} registros`}
                  aria-label={`${item.registrations} registros`}
                  className={`animate-safe-bar-grow-y w-3.5 rounded-t-[3px] bg-series-1 transition-opacity sm:w-4 ${index === ultimo ? '' : 'opacity-75 group-hover:opacity-100'}`}
                  style={{ height: `${max === 0 ? 0 : (item.registrations / max) * 100}%`, animationDelay: `${index * 30}ms` }}
                />
                <span
                  title={`${item.subscriptions} suscripciones`}
                  aria-label={`${item.subscriptions} suscripciones`}
                  className={`animate-safe-bar-grow-y w-3.5 rounded-t-[3px] bg-emerald-brand transition-opacity sm:w-4 ${index === ultimo ? '' : 'opacity-75 group-hover:opacity-100'}`}
                  style={{ height: `${max === 0 ? 0 : (item.subscriptions / max) * 100}%`, animationDelay: `${index * 30 + 15}ms` }}
                />
              </div>
              <span className={`whitespace-nowrap text-[11.5px] ${index === ultimo ? 'font-semibold text-ink-900' : 'text-ink-500'}`}>
                {monthLabel(item.month)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </AdminCard>
  )
}
