import { cn } from '@/lib/utils'

/**
 * Bloque de carga con la forma final del contenido (dueña: Persona A).
 * Reserva el espacio para que no haya salto de layout al llegar los datos (H9).
 * El brillo se apaga con `prefers-reduced-motion`.
 */
export function Skeleton({ className, alto, ancho }: { className?: string; alto?: number | string; ancho?: number | string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('relative block overflow-hidden rounded-md bg-surface', className)}
      style={{ height: alto, width: ancho }}
    >
      <span className="animate-safe-shimmer absolute inset-0 bg-gradient-to-r from-transparent via-card/70 to-transparent" />
    </span>
  )
}

/** Skeleton de un gráfico: título, área de dibujo y leyenda. */
export function ChartSkeleton({ alto = 240 }: { alto?: number }) {
  return (
    <div role="status" aria-label="Cargando gráfico" className="flex flex-col gap-3">
      <Skeleton alto={alto} className="rounded-lg" />
      <div className="flex gap-4">
        <Skeleton alto={12} ancho={72} />
        <Skeleton alto={12} ancho={72} />
      </div>
    </div>
  )
}
