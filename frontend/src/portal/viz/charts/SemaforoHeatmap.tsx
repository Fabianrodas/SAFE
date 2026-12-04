// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion } from 'motion/react'
import type { Factor, SemaforoCelda, SemaforoHeatmapProps } from '../types'
import { DURACION, EASE_OUT, useReducedMotion } from '../core/motion-tokens'
import { SEMAFORO_META } from '../core/semaforo'
import { SemaforoBadge } from './SemaforoBadge'

const FACTORES: { id: Factor; nombre: string }[] = [
  { id: 'LIQUIDEZ', nombre: 'Liquidez' },
  { id: 'SOLVENCIA', nombre: 'Solvencia' },
  { id: 'GESTION', nombre: 'Gestión' },
  { id: 'RENTABILIDAD', nombre: 'Rentabilidad' },
]

const PRIORIDAD = { ROJO: 0, AMARILLO: 1, NO_INTERPRETABLE: 2, NO_DISPONIBLE: 3, VERDE: 4 } as const

function Celda({ celda, orden, onSeleccionar }: { celda: SemaforoCelda; orden: number; onSeleccionar?: (codigo: string) => void }) {
  const reducir = useReducedMotion()
  const meta = SEMAFORO_META[celda.semaforo]
  const Icono = meta.icono
  const etiqueta = `${celda.nombre}: ${celda.valorFormateado}, ${meta.texto.toLowerCase()}`
  const clase = `group relative grid h-9 w-9 place-items-center rounded-lg ${meta.solido} text-white`
  const contenido = (
    <>
      <Icono className="h-4 w-4" aria-hidden="true" strokeWidth={2.4} />
      {/* Etiqueta flotante al pasar o enfocar; el valor también está en la lista de abajo. */}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 w-max max-w-[220px] -translate-x-1/2 translate-y-1 rounded-md bg-ink-900 px-2 py-1 text-[12px] text-card opacity-0 transition-[opacity,transform] duration-[var(--dur-fast)] ease-[var(--ease-out-strong)] group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
      >
        {celda.nombre} · {celda.valorFormateado}
      </span>
    </>
  )
  return (
    <motion.li
      initial={reducir ? false : { opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: reducir ? 0 : DURACION.base, ease: EASE_OUT, delay: reducir ? 0 : orden * 0.02 }}
    >
      {onSeleccionar ? (
        <button
          type="button"
          aria-label={etiqueta}
          onClick={() => onSeleccionar(celda.codigo)}
          className={`${clase} transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out-strong)] hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
        >
          {contenido}
        </button>
      ) : (
        <span tabIndex={0} aria-label={etiqueta} className={`${clase} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}>
          {contenido}
        </span>
      )}
    </motion.li>
  )
}

/**
 * Mapa del semáforo por factor: una celda por indicador, con icono y nombre accesible.
 * Debajo, los que requieren atención con su valor, para responder "qué hago" sin abrir otra pantalla.
 */
export function SemaforoHeatmap({ celdas, onSeleccionar }: SemaforoHeatmapProps) {
  const atencion = celdas
    .filter((c) => c.semaforo === 'ROJO' || c.semaforo === 'AMARILLO')
    .sort((a, b) => PRIORIDAD[a.semaforo] - PRIORIDAD[b.semaforo])
  let orden = 0

  return (
    <div className="flex flex-col gap-5">
      <dl className="flex flex-col gap-3">
        {FACTORES.map((f) => {
          const delFactor = celdas.filter((c) => c.factor === f.id)
          if (delFactor.length === 0) return null
          return (
            <div key={f.id} className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3">
              <dt className="text-[13px] font-medium text-ink-700">{f.nombre}</dt>
              <dd>
                <ul className="flex flex-wrap gap-1.5" aria-label={`Indicadores de ${f.nombre.toLowerCase()}`}>
                  {delFactor.map((c) => <Celda key={c.codigo} celda={c} orden={orden++} onSeleccionar={onSeleccionar} />)}
                </ul>
              </dd>
            </div>
          )
        })}
      </dl>

      {atencion.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line/70 pt-4">
          <h3 className="text-[13px] font-semibold text-ink-900">Requieren atención</h3>
          <ul className="flex flex-col divide-y divide-line/70">
            {atencion.map((c) => (
              <li key={c.codigo} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 text-[14px] text-ink-900">{c.nombre}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="num text-[14px] font-semibold text-ink-900">{c.valorFormateado}</span>
                  <SemaforoBadge semaforo={c.semaforo} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
