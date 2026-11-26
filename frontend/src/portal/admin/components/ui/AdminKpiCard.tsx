import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { KpiTile } from '@/portal/viz'
import type { KpiDefinition } from '@/portal/admin/types'

/**
 * KPI del admin sobre el `KpiTile` del portal: mismo aspecto que Empresa y Colaborador.
 * Los valores de texto ("3 / 10 min", una fecha) usan la misma tarjeta sin animación numérica.
 */
export function AdminKpiCard({ item }: { item: KpiDefinition }) {
  if (typeof item.value === 'number') {
    return (
      <KpiTile
        titulo={item.title}
        ayudaTema={item.ayuda ? item.title : undefined}
        ayudaTexto={item.ayuda}
        valor={item.value}
        unidad="NUMERO"
        icon={item.icon}
        subtitulo={item.note}
        delta={item.delta}
        serie={item.serie}
        href={item.href}
      />
    )
  }
  const Icono = item.icon
  return (
    <article className="flex min-h-[148px] flex-col gap-2.5 rounded-xl border border-line bg-card p-4">
      <div className="flex min-w-0 items-center gap-2 text-ink-700">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
          <Icono className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h3 className="text-[13px] font-semibold leading-tight">{item.title}</h3>
        {item.ayuda && <AyudaInfo tema={item.title} texto={item.ayuda} />}
      </div>
      <p className="font-sans text-[32px] font-semibold leading-none tracking-tight text-ink-900">{item.value}</p>
      <p className="text-[13px] leading-snug text-ink-500">{item.note}</p>
    </article>
  )
}
