// Dueño: Persona B. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion, useReducedMotion } from 'motion/react'
import type { Factor, FactorBarsProps, Semaforo } from '../types'
import { SEMAFORO_META } from './semaforo-meta'

const FACTOR_LABEL: Record<Factor, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}
const ORDEN: Semaforo[] = ['VERDE', 'AMARILLO', 'ROJO', 'NO_DISPONIBLE', 'NO_INTERPRETABLE']

/** Por factor: barra apilada con el conteo por color y, si existe, el puntaje del backend. */
export function FactorBars({ factores }: FactorBarsProps) {
  const reducir = useReducedMotion()
  const conPuntaje = factores.some((f) => f.puntaje !== null)
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {factores.map((f, i) => {
          const total = ORDEN.reduce((s, k) => s + f.conteo[k], 0)
          const texto = ORDEN.filter((k) => f.conteo[k] > 0)
            .map((k) => `${f.conteo[k]} ${SEMAFORO_META[k].etiqueta.toLowerCase()}`)
            .join(', ')
          return (
            <li key={f.factor} className="grid grid-cols-[96px_1fr_auto] items-center gap-3">
              <span className="text-[13px] font-semibold text-ink-900">{FACTOR_LABEL[f.factor]}</span>
              <motion.div
                role="img"
                aria-label={`${FACTOR_LABEL[f.factor]}: ${texto || 'sin indicadores'}`}
                title={texto}
                className="flex h-3 gap-[2px] overflow-hidden rounded-[4px] bg-surface"
                style={{ originX: 0 }}
                initial={reducir ? false : { scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 0.6, delay: i * 0.04, ease: [0.23, 1, 0.32, 1] }}
              >
                {total > 0 && ORDEN.filter((k) => f.conteo[k] > 0).map((k) => (
                  <span key={k} className={SEMAFORO_META[k].marca} style={{ flexGrow: f.conteo[k] }} />
                ))}
              </motion.div>
              <span className="num w-16 text-right text-[13px] text-ink-700">
                {conPuntaje ? (f.puntaje === null ? '—' : <strong className="text-ink-900">{Math.round(f.puntaje)}</strong>) : `${f.conteo.VERDE}/${total}`}
              </span>
            </li>
          )
        })}
      </ul>
      <ul aria-label="Leyenda" className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-ink-700">
        {ORDEN.map((k) => {
          const Icon = SEMAFORO_META[k].icon
          return (
            <li key={k} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${SEMAFORO_META[k].marca}`} />
              <Icon className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
              {SEMAFORO_META[k].etiqueta}
            </li>
          )
        })}
        <li className="text-ink-500">{conPuntaje ? 'Derecha: puntaje del factor (0–100)' : 'Derecha: indicadores en verde'}</li>
      </ul>
    </div>
  )
}
