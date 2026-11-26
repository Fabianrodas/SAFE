import type { Umbrales } from '@/portal/viz'
import { SEMAFORO_META } from '@/portal/viz/charts/semaforo-meta'
import { dominioBullet, zonasBullet } from '@/portal/viz/charts/logica-b'

/** Bullet compacto para filas de tabla: zonas del semáforo y marca del valor. */
export function MiniBullet({ valor, umbrales, etiqueta }: { valor: number | null; umbrales: Umbrales | null; etiqueta: string }) {
  const dominio = dominioBullet([valor, umbrales?.bueno, umbrales?.regular])
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - dominio[0]) / (dominio[1] - dominio[0])) * 100))
  return (
    <div role="img" aria-label={etiqueta} title={etiqueta} className="relative h-3 w-full min-w-24">
      <div className="absolute inset-0 flex gap-[2px] overflow-hidden rounded-[3px] bg-surface">
        {umbrales && zonasBullet(umbrales, dominio).map((z) => (
          <span key={z.semaforo} className={SEMAFORO_META[z.semaforo].zona} style={{ width: `${pct(z.hasta) - pct(z.desde)}%` }} />
        ))}
      </div>
      {valor !== null && (
        <span className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-navy-900 ring-2 ring-card dark:bg-ink-900" style={{ left: `${pct(valor)}%` }} />
      )}
    </div>
  )
}
