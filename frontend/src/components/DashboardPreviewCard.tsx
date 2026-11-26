import { CalendarClock, Gauge, ShieldCheck, TrendingUp } from 'lucide-react'
import { useCountUp } from '@/hooks/useCountUp'
import { cn } from '@/lib/utils'

const kpis = [
  {
    icon: TrendingUp,
    label: 'Ingresos del mes',
    target: 42180,
    format: 'currency' as const,
    trend: '+12% vs mes anterior',
    accent: 'positive' as const,
  },
  {
    icon: CalendarClock,
    label: 'Obligaciones pendientes',
    target: 2,
    format: 'integer' as const,
    trend: '1 vence en 3 días',
    accent: 'warning' as const,
  },
  {
    icon: Gauge,
    label: 'Salud financiera',
    target: 87,
    format: 'score' as const,
    trend: 'Saludable',
    accent: 'positive' as const,
  },
  {
    icon: ShieldCheck,
    label: 'Cumplimiento SRI',
    target: 96,
    format: 'percent' as const,
    trend: 'Al día',
    accent: 'positive' as const,
  },
]

const chartBars = [42, 55, 38, 64, 72, 88]

/** Mes anterior al actual ("octubre 2026"): las declaraciones del mockup siempre se ven vigentes. */
function periodoAnterior(hoy: Date) {
  const mes = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)
  return new Intl.DateTimeFormat('es-EC', { month: 'long', year: 'numeric' }).format(mes).replace(' de ', ' ')
}

function obligacionesDe(hoy: Date) {
  const periodo = periodoAnterior(hoy)
  return [
    { nombre: `IVA · ${periodo}`, estado: 'Pendiente', tono: 'warning' as const },
    { nombre: `Retenciones · ${periodo}`, estado: 'Al día', tono: 'positive' as const },
  ]
}

const mesesCortos = (hoy: Date) =>
  Array.from({ length: 6 }, (_, i) =>
    new Intl.DateTimeFormat('es-EC', { month: 'short' })
      .format(new Date(hoy.getFullYear(), hoy.getMonth() - 5 + i, 1))
      .replace('.', ''),
  )

function formatKpiValue(format: (typeof kpis)[number]['format'], value: number) {
  if (format === 'currency') {
    return `$${Math.round(value).toLocaleString('es-EC')}`
  }
  if (format === 'percent') {
    return `${Math.round(value)}%`
  }
  if (format === 'score') {
    return `${Math.round(value)}/100`
  }
  return `${Math.round(value)}`
}

function KpiTile({ kpi, inView, delay }: { kpi: (typeof kpis)[number]; inView: boolean; delay: number }) {
  const value = useCountUp(kpi.target, inView, delay)
  const Icon = kpi.icon

  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <span
        className={cn(
          'grid h-9 w-9 place-items-center rounded-lg',
          kpi.accent === 'positive' ? 'bg-emerald-soft text-emerald-deep' : 'bg-amber-soft text-amber-deep',
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <p className="num mt-3 text-xl font-bold text-ink-900">{formatKpiValue(kpi.format, value)}</p>
      <p className="mt-0.5 text-xs text-ink-500">{kpi.label}</p>
      <p
        className={cn(
          'mt-1 text-xs font-medium',
          kpi.accent === 'positive' ? 'text-emerald-deep' : 'text-amber-deep',
        )}
      >
        {kpi.trend}
      </p>
    </div>
  )
}

export function DashboardPreviewCard({ inView, className }: { inView: boolean; className?: string }) {
  const capital = useCountUp(186420, inView, 1100)
  const hoy = new Date()
  const fechaHoy = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }).format(hoy)
  const obligaciones = obligacionesDe(hoy)
  const meses = mesesCortos(hoy)

  return (
    <div className={cn('surface-card overflow-hidden text-left', className)}>
      <div className="flex items-center gap-2 border-b border-line bg-surface px-4 py-3">
        <span className="h-3 w-3 rounded-full bg-[#f4645c]/70" />
        <span className="h-3 w-3 rounded-full bg-[#fdbc40]/70" />
        <span className="h-3 w-3 rounded-full bg-[#34c749]/70" />
        <span className="flex-1 text-center text-xs font-medium text-ink-500">
          Panel de empresa — SAFE
        </span>
      </div>

      <div className="p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-navy-100 text-sm font-semibold text-navy-700">
              M
            </span>
            <div>
              <p className="text-sm font-semibold text-ink-900">Hola, María</p>
              <p className="text-xs text-ink-500">Comercial Andina S.A. · hoy, {fechaHoy}</p>
            </div>
          </div>
          <span className="rounded-full bg-navy-100 px-3 py-1 text-xs font-medium text-navy-700">
            Este mes
          </span>
        </div>

        <div className="mt-8 border-t border-line pt-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            Capital bajo control
          </p>
          <div className="mt-2 flex flex-wrap items-baseline gap-3">
            <span className="num font-display text-5xl font-bold text-ink-900">
              ${Math.round(capital).toLocaleString('es-EC')}
            </span>
            <span className="rounded-full bg-emerald-soft px-2.5 py-1 text-xs font-semibold text-emerald-deep">
              +8.4%
            </span>
            <span className="text-xs text-ink-500">vs. mes anterior</span>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-4 gap-4">
          {kpis.map((kpi, i) => (
            <KpiTile key={kpi.label} kpi={kpi} inView={inView} delay={900 + i * 120} />
          ))}
        </div>

        <div className="mt-6 rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-ink-500">Ingresos de los últimos 6 meses</p>
            <span className="text-xs font-semibold text-emerald-deep">+12% este mes</span>
          </div>
          <div className="relative mt-4 h-28">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              {[0, 1, 2].map((n) => <span key={n} className="border-t border-dashed border-line" />)}
            </div>
            <div className="relative flex h-full items-end gap-3">
              {chartBars.map((h, i) => (
                <span
                  key={i}
                  className={cn(
                    'flex-1 rounded-t-md transition-[height] duration-700 ease-out',
                    i === chartBars.length - 1 ? 'bg-navy-500' : 'bg-navy-500/45',
                  )}
                  style={{
                    height: inView ? `${h}%` : '8%',
                    transitionDelay: `${300 + i * 70}ms`,
                  }}
                />
              ))}
            </div>
          </div>
          <div className="mt-2 flex gap-3">
            {meses.map((m, i) => (
              <span key={m + i} className={cn('flex-1 text-center text-[11px] capitalize', i === meses.length - 1 ? 'font-semibold text-ink-900' : 'text-ink-500')}>
                {m}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-6 space-y-2">
          {obligaciones.map((o) => (
            <div
              key={o.nombre}
              className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3"
            >
              <span className="text-sm font-medium text-ink-900">{o.nombre}</span>
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-semibold',
                  o.tono === 'positive'
                    ? 'bg-emerald-soft text-emerald-deep'
                    : 'bg-amber-soft text-amber-deep',
                )}
              >
                {o.estado}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
