// Dueño: Persona C. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { CircleCheck, Clock, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { EstadoObligacion, ObligacionesTimelineProps } from '../types'
import { formatValor } from '../format'
import { diasHasta, textoDias } from './logica-c'

const ESTADO: Record<EstadoObligacion, { etiqueta: string; marca: string; texto: string; icon: LucideIcon }> = {
  VENCIDA: { etiqueta: 'Vencida', marca: 'bg-destructive', texto: 'text-destructive', icon: OctagonAlert },
  PROXIMA: { etiqueta: 'Próxima', marca: 'bg-amber-brand', texto: 'text-amber-deep', icon: TriangleAlert },
  PENDIENTE: { etiqueta: 'Pendiente', marca: 'bg-ink-500', texto: 'text-ink-700', icon: Clock },
  CUMPLIDA: { etiqueta: 'Cumplida', marca: 'bg-navy-600', texto: 'text-navy-700', icon: CircleCheck },
}

const fechaCorta = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const fecha = (iso: string) => fechaCorta.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)).replace('.', '')

/** Próximos vencimientos sobre una línea de `dias` días desde hoy; las vencidas quedan al inicio. */
export function ObligacionesTimeline({ hoy, dias = 30, items }: ObligacionesTimelineProps) {
  const reducir = useReducedMotion()
  const enVentana = items
    .map((item) => ({ ...item, faltan: diasHasta(hoy, item.vence) }))
    .filter((item) => item.faltan <= dias && (item.faltan >= 0 || item.estado === 'VENCIDA'))
    .sort((a, b) => a.faltan - b.faltan)
  const pos = (faltan: number) => (Math.max(0, Math.min(dias, faltan)) / dias) * 100

  if (enVentana.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-500">
        No hay vencimientos en los próximos {dias} días.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="hidden sm:block" aria-hidden="true">
        <div className="relative h-8">
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-surface" />
          {enVentana.map((item, i) => (
            <motion.span
              key={item.id}
              title={`${item.nombre}: ${fecha(item.vence)}`}
              className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card ${ESTADO[item.estado].marca}`}
              style={{ left: `${pos(item.faltan)}%` }}
              initial={reducir ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: i * 0.04, ease: [0.23, 1, 0.32, 1] }}
            />
          ))}
        </div>
        <div className="flex justify-between text-[11px] text-ink-500">
          <span>Hoy · {fecha(hoy)}</span>
          <span>+{Math.round(dias / 2)} días</span>
          <span>+{dias} días</span>
        </div>
      </div>

      <ol className="flex flex-col divide-y divide-line/70">
        {enVentana.map((item) => {
          const meta = ESTADO[item.estado]
          const Icon = meta.icon
          const contenido = (
            <>
              <span className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-surface py-1.5 text-center">
                <span className="num text-[16px] font-semibold leading-none text-ink-900">{item.vence.slice(8, 10)}</span>
                <span className="mt-0.5 text-[11px] uppercase text-ink-500">{fecha(item.vence).split(' ')[1]}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold leading-snug text-ink-900">{item.nombre}</span>
                <span className={`mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold ${meta.texto}`}>
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {meta.etiqueta} · {textoDias(item.faltan)}
                </span>
              </span>
              {item.monto !== undefined && item.monto !== null && (
                <span className="num shrink-0 text-[13px] font-semibold text-ink-900">{formatValor(item.monto, 'MONEDA', { centavos: true })}</span>
              )}
            </>
          )
          return (
            <li key={item.id}>
              {item.href ? (
                <Link to={item.href} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors duration-[var(--dur-fast)] hover:bg-surface/70">
                  {contenido}
                </Link>
              ) : (
                <div className="flex items-center gap-3 py-2.5">{contenido}</div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
