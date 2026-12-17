// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { m, useReducedMotion } from 'motion/react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import type { BulletIndicatorProps } from '../types'
import { formatDelta, formatEje, formatValor } from '../format'
import { SemaforoChip } from './SemaforoChip'
import { SEMAFORO_META } from './semaforo-meta'
import { dominioBullet, zonasBullet } from './logica-b'

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

function finito(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}



export function BulletIndicator({ codigo, nombre, valor, unidad, semaforo, umbrales, anterior, referencia, mejorSiMayor }: BulletIndicatorProps) {
  const reducir = useReducedMotion()
  const dominio = dominioBullet([valor, anterior, umbrales?.bueno, umbrales?.regular])
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - dominio[0]) / (dominio[1] - dominio[0])) * 100))
  const zonas = umbrales ? zonasBullet(umbrales, dominio) : []
  const hayValor = finito(valor)
  const delta = hayValor && finito(anterior) ? valor - anterior : null
  const subirEsMejor = umbrales?.mejorSiMayor ?? mejorSiMayor ?? null
  const favorable = delta === null || delta === 0 || subirEsMejor === null ? null : (delta > 0) === subirEsMejor
  const nombreAnterior = referencia ?? 'Periodo anterior'
  const DeltaIcon = delta !== null && delta < 0 ? ArrowDownRight : ArrowUpRight

  const resumen = [
    `${nombre}: ${hayValor ? formatValor(valor, unidad) : 'sin dato'}, ${SEMAFORO_META[semaforo].etiqueta.toLowerCase()}.`,
    umbrales
      ? `Saludable ${umbrales.mejorSiMayor ? 'desde' : 'hasta'} ${formatValor(umbrales.bueno, unidad)}; riesgo ${umbrales.mejorSiMayor ? 'bajo' : 'sobre'} ${formatValor(umbrales.regular, unidad)}.`
      : '',
    finito(anterior) ? `${nombreAnterior}: ${formatValor(anterior, unidad)}.` : '',
  ].filter(Boolean).join(' ')

  return (
    <figure data-codigo={codigo} className="flex h-full flex-col gap-3 rounded-xl border border-line bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink-900">{nombre}</h3>
        <SemaforoChip semaforo={semaforo} />
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`font-display text-[28px] font-semibold leading-none ${hayValor ? 'text-ink-900' : 'text-ink-500'}`}>
          {hayValor ? formatValor(valor, unidad) : 'Sin dato'}
        </span>
        {delta !== null && (
          <span
            className={`inline-flex items-center gap-0.5 text-[13px] font-semibold ${favorable === null ? 'text-ink-500' : favorable ? 'text-emerald-deep' : 'text-destructive'}`}
          >
            <DeltaIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {formatDelta({ valor: delta }, unidad)}
            <span className="sr-only">{favorable === null ? '' : favorable ? ', mejora' : ', empeora'}</span>
          </span>
        )}
      </div>

      <div className="mt-auto" title={resumen}>
        <div className="relative h-5" role="img" aria-label={resumen}>
          {zonas.length > 0 ? (
            <div className="absolute inset-0 flex gap-[2px] overflow-hidden rounded-[4px]">
              {zonas.map((z) => (
                <span key={z.semaforo} className={SEMAFORO_META[z.semaforo].zona} style={{ width: `${pct(z.hasta) - pct(z.desde)}%` }} />
              ))}
            </div>
          ) : (
            <div className="absolute inset-0 rounded-[4px] bg-surface" />
          )}
          {hayValor && (
            <m.span
              className="absolute left-0 top-1/2 h-2 -translate-y-1/2 rounded-r-[4px] bg-navy-900 dark:bg-ink-900"
              style={{ width: `${pct(valor)}%`, originX: 0 }}
              initial={reducir ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.6, ease: EASE_OUT }}
            />
          )}
          {finito(anterior) && (
            <span
              className="absolute top-0 h-full w-0.5 -translate-x-1/2 rounded-full bg-ink-700"
              style={{ left: `${pct(anterior)}%` }}
            />
          )}
        </div>
        {umbrales && (
          <p className="num mt-1.5 text-[11px] text-ink-500" aria-hidden="true">
            Saludable {umbrales.mejorSiMayor ? '≥' : '≤'} {formatEje(umbrales.bueno, unidad)} · Riesgo {umbrales.mejorSiMayor ? '<' : '>'} {formatEje(umbrales.regular, unidad)}
          </p>
        )}
        {finito(anterior) && (
          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-500" aria-hidden="true">
            <span className="h-3 w-0.5 rounded-full bg-ink-700" /> {nombreAnterior}
          </p>
        )}
      </div>
      <figcaption className="sr-only">{resumen}</figcaption>
    </figure>
  )
}
