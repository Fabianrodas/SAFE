// Dueño: Persona A. Nadie más edita este archivo; para cambiar sus props, pídelo a la Persona A (types.ts).
import { motion } from 'motion/react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { ShieldCheck } from 'lucide-react'
import type { Factor, HealthHeroProps, Semaforo } from '../types'
import { formatMesLargo } from '../format'
import { DURACION, EASE_OUT, useReducedMotion } from '../core/motion-tokens'
import { Skeleton } from '../core/Skeleton'
import { ProgressRing } from './ProgressRing'
import { SEMAFORO_META } from '../core/semaforo'

const ORDEN: Semaforo[] = ['VERDE', 'AMARILLO', 'ROJO', 'NO_DISPONIBLE', 'NO_INTERPRETABLE']
const PLURAL: Record<Semaforo, string> = {
  VERDE: 'saludables',
  AMARILLO: 'en atención',
  ROJO: 'en riesgo',
  NO_DISPONIBLE: 'sin dato',
  NO_INTERPRETABLE: 'no interpretables',
}
const FACTOR: Record<Factor, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}

/** Barra segmentada del semáforo: proporción de indicadores por estado, con 2 px de separación. */
function BarraSemaforo({ conteo }: { conteo: HealthHeroProps['conteo'] }) {
  const reducir = useReducedMotion()
  const total = ORDEN.reduce((suma, s) => suma + conteo[s], 0)
  if (total === 0) return null
  return (
    <div className="flex flex-col gap-2.5">
      <motion.div
        className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full"
        style={{ originX: 0 }}
        initial={reducir ? false : { scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: reducir ? 0 : DURACION.grafico, ease: EASE_OUT }}
        aria-hidden="true"
      >
        {ORDEN.filter((s) => conteo[s] > 0).map((s) => (
          <span key={s} className={SEMAFORO_META[s].solido} style={{ flexGrow: conteo[s], flexBasis: 0 }} />
        ))}
      </motion.div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Indicadores por estado">
        {ORDEN.filter((s) => conteo[s] > 0).map((s) => {
          const meta = SEMAFORO_META[s]
          const Icono = meta.icono
          return (
            <li key={s} className="flex items-center gap-1.5 text-[13px] text-ink-700">
              <Icono className={`h-4 w-4 ${meta.tinta}`} aria-hidden="true" strokeWidth={2.2} />
              <span className="num font-semibold text-ink-900">{conteo[s]}</span> {PLURAL[s]}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Cabecera de salud financiera del dashboard.
 * Solo muestra un puntaje cuando el backend lo calculó con reglas validadas (H13):
 * nunca calcula ni estima uno por su cuenta.
 */
export function HealthHero({ estado, puntaje, etiqueta, conteo, factores = [], periodo, cargando, ayudaTema, ayudaTexto }: HealthHeroProps) {
  if (cargando) {
    return (
      <section role="status" aria-label="Cargando salud financiera" className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-6">
        <Skeleton alto={14} ancho={180} />
        <Skeleton alto={34} ancho="60%" />
        <Skeleton alto={12} />
      </section>
    )
  }

  const total = ORDEN.reduce((suma, s) => suma + conteo[s], 0)
  const verdes = conteo.VERDE
  const conPuntaje = estado === 'CALCULADO' && puntaje !== null

  return (
    <section
      aria-labelledby="salud-financiera-titulo"
      className="relative overflow-hidden rounded-2xl border border-line bg-card p-6"
    >
      <div className="flex flex-col gap-6 md:flex-row md:items-center">
        {conPuntaje && (
          <ProgressRing
            valor={puntaje / 100}
            etiqueta={String(Math.round(puntaje))}
            detalle={etiqueta}
            tamano="lg"
            tono={puntaje >= 80 ? 'VERDE' : puntaje >= 60 ? 'neutro' : puntaje >= 40 ? 'AMARILLO' : 'ROJO'}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink-500">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span id="salud-financiera-titulo">Salud financiera</span>
              {ayudaTema && ayudaTexto && <AyudaInfo tema={ayudaTema} texto={ayudaTexto} />}
              {periodo && <span>· {formatMesLargo(periodo)}</span>}
            </p>
            {estado === 'SIN_DATOS' || total === 0 ? (
              <p className="mt-2 text-[15px] text-ink-700">Confirma un registro financiero para ver la cobertura diagnóstica.</p>
            ) : (
              <>
                <p className="mt-1.5 text-[26px] font-semibold leading-tight tracking-tight text-ink-900">
                  <span className="num">{verdes}</span> de <span className="num">{total}</span> indicadores saludables
                </p>
                {!conPuntaje && (
                  <p className="mt-1 max-w-[70ch] text-[13px] leading-relaxed text-ink-500">
                    No se generó un puntaje de salud: las reglas de evaluación y sus pesos están pendientes de validación profesional.
                  </p>
                )}
              </>
            )}
          </div>
          <BarraSemaforo conteo={conteo} />
        </div>

        {conPuntaje && factores.length > 0 && (
          <dl className="grid min-w-[220px] grid-cols-1 gap-2.5">
            {factores.map((f) => (
              <div key={f.factor} className="flex flex-col gap-1">
                <div className="flex justify-between text-[12px]">
                  <dt className="text-ink-700">{FACTOR[f.factor]}</dt>
                  <dd className="num font-semibold text-ink-900">{f.puntaje === null ? '—' : Math.round(f.puntaje)}</dd>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                  <div className="h-full rounded-full bg-series-1" style={{ width: `${Math.max(0, Math.min(100, f.puntaje ?? 0))}%` }} />
                </div>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  )
}
