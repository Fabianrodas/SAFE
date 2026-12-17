// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { Link } from 'react-router-dom'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { KpiTileProps } from '../types'
import { formatCambio, formatDelta, formatValor } from '../format'
import { AnimatedNumber } from '../core/motion'
import { Skeleton } from '../core/Skeleton'
import { Sparkline } from './Sparkline'
import { SemaforoBadge } from './SemaforoBadge'

const ALTO_TARJETA = 'min-h-[148px]'

function DeltaChip({ delta, unidad }: Pick<Required<KpiTileProps>, 'delta' | 'unidad'>) {
  if (!delta) return null
  const Flecha = delta.valor > 0 ? ArrowUpRight : delta.valor < 0 ? ArrowDownRight : Minus
  // El color dice si es bueno; la flecha, hacia dónde se movió (H15).
  const tono = delta.favorable === true
    ? 'bg-emerald-soft text-emerald-deep'
    : delta.favorable === false
      ? 'bg-danger-soft text-destructive'
      : 'bg-surface text-ink-700'
  const lectura = delta.favorable === true ? 'favorable' : delta.favorable === false ? 'desfavorable' : 'sin criterio'
  return (
    <span title={delta.porcentaje != null ? formatDelta(delta, unidad) : undefined} className={cn('num inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[12px] font-semibold', tono)}>
      <Flecha className="h-3.5 w-3.5" aria-hidden="true" strokeWidth={2.4} />
      {delta.porcentaje != null ? formatCambio(delta.porcentaje) : formatDelta(delta, unidad)}
      <span className="sr-only"> vs. {delta.referencia ?? 'periodo anterior'}, {lectura}</span>
    </span>
  )
}

export function KpiTile({
  titulo,
  ayudaTema,
  ayudaTexto,
  valor,
  unidad,
  icon: Icono,
  subtitulo,
  delta,
  serie,
  semaforo,
  href,
  cargando,
  error,
}: KpiTileProps) {
  if (cargando) {
    return (
      <div role="status" aria-label={`Cargando ${titulo}`} className={cn('flex flex-col gap-3 rounded-xl border border-line bg-card p-4', ALTO_TARJETA)}>
        <Skeleton alto={14} ancho="55%" />
        <Skeleton alto={32} ancho="70%" />
        <Skeleton alto={28} />
      </div>
    )
  }

  const tendencia = serie?.filter((v) => typeof v === 'number').length ?? 0
  const contenido = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-ink-700">
          {Icono && (
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700">
              <Icono className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            </span>
          )}
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="text-[13px] font-semibold leading-tight">{titulo}</h3>
            {ayudaTema && ayudaTexto && <AyudaInfo tema={ayudaTema} texto={ayudaTexto} />}
          </div>
        </div>
        {semaforo && <SemaforoBadge semaforo={semaforo} />}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {error ? (
          <span className="text-[14px] text-ink-500">{error}</span>
        ) : valor === null ? (
          <span className="font-sans text-[32px] font-semibold leading-none tracking-tight text-ink-500">Sin datos</span>
        ) : (
          <AnimatedNumber
            valor={valor}
            formatear={(v) => formatValor(v, unidad)}
            className="font-sans text-[32px] font-semibold leading-none tracking-tight text-ink-900"
          />
        )}
        {delta && <DeltaChip delta={delta} unidad={unidad} />}
      </div>

      {subtitulo && <p className="text-[13px] leading-snug text-ink-500">{subtitulo}</p>}

      {tendencia >= 2 && serie && (
        <div className="mt-auto">
          <Sparkline valores={serie} ariaLabel={`Tendencia de ${titulo.toLowerCase()}`} tono="neutro" />
        </div>
      )}
    </>
  )

  const base = cn('group flex flex-col gap-2.5 rounded-xl border border-line bg-card p-4', ALTO_TARJETA)
  if (href) {
    return (
      <Link
        to={href}
        className={cn(
          base,
          'transition-[transform,box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-out-strong)]',
          'hover:-translate-y-0.5 hover:border-navy-500/40 hover:shadow-[var(--shadow-float)] active:translate-y-0 active:scale-[0.99]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        )}
      >
        {contenido}
      </Link>
    )
  }
  return <article className={base}>{contenido}</article>
}
