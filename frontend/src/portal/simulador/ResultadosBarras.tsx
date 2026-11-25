import { motion, useReducedMotion } from 'motion/react'
import type { CompanySimulation } from '@/api/public'
import { formatValor } from '@/portal/viz'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SIMULADOR } from './ayudas-campos'

/** Identidad fija de series: ingresos azul, gastos naranja, utilidad violeta. */
const SERIE: Record<string, { color: string; orden: number }> = {
  INGRESO_ADICIONAL: { color: 'bg-series-1', orden: 0 },
  COSTO_TOTAL: { color: 'bg-series-2', orden: 1 },
  IMPACTO_NETO: { color: 'bg-series-3', orden: 2 },
}

/**
 * Ingreso, costo e impacto del escenario en una sola escala desde cero.
 * El backend no define una línea base real (baseline_comparison NOT_CONFIGURED),
 * así que se compara lo que el escenario suma contra lo que cuesta.
 */
export function ResultadosBarras({ simulacion }: { simulacion: CompanySimulation }) {
  const reducir = useReducedMotion()
  const filas = simulacion.results
    .filter((r) => r.codigo in SERIE && r.tipo_resultado === 'MONEDA' && Number.isFinite(Number(r.value)))
    .sort((a, b) => SERIE[a.codigo].orden - SERIE[b.codigo].orden)
    .map((r) => ({ ...r, valor: Number(r.value) }))
  if (filas.length < 2) return null

  const maxAbs = Math.max(...filas.map((f) => Math.abs(f.valor))) || 1
  const hayNegativos = filas.some((f) => f.valor < 0)
  const cero = hayNegativos ? 50 : 0
  const ancho = (v: number) => (Math.abs(v) / maxAbs) * (hayNegativos ? 50 : 100)
  const neto = filas.find((f) => f.codigo === 'IMPACTO_NETO')

  return (
    <section aria-labelledby="balance-escenario" className="rounded-xl border border-line bg-card p-5">
      <div className="flex items-center gap-1.5">
        <h2 id="balance-escenario" className="text-[16px] font-semibold text-ink-900">¿Compensa el escenario?</h2>
        <AyudaInfo tema="¿Compensa el escenario?" texto={AYUDA_SIMULADOR.balance} />
      </div>
      {neto && (
        <p className="mt-1 text-[13px] text-ink-700">
          {neto.valor >= 0
            ? `El ingreso adicional cubre el costo y deja ${formatValor(neto.valor, 'MONEDA')} de utilidad.`
            : `El costo supera al ingreso adicional en ${formatValor(Math.abs(neto.valor), 'MONEDA')}.`}
        </p>
      )}
      <ul className="mt-4 flex flex-col gap-3">
        {filas.map((f, i) => (
          <li key={f.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)_auto]">
            <span className="text-[13px] font-semibold text-ink-900">{f.nombre}</span>
            <div className="relative h-6" role="img" aria-label={`${f.nombre}: ${formatValor(f.valor, 'MONEDA')}`}>
              {hayNegativos && <span className="absolute inset-y-0 left-1/2 w-px bg-chart-axis" />}
              <motion.span
                className={`absolute inset-y-1 ${SERIE[f.codigo].color} ${f.valor >= 0 ? 'rounded-r-[4px]' : 'rounded-l-[4px]'}`}
                style={{
                  left: `${f.valor >= 0 ? cero : cero - ancho(f.valor)}%`,
                  width: `${ancho(f.valor)}%`,
                  originX: f.valor >= 0 ? 0 : 1,
                }}
                initial={reducir ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.6, delay: i * 0.04, ease: [0.23, 1, 0.32, 1] }}
              />
            </div>
            <span className="num text-right text-[14px] font-semibold text-ink-900">{formatValor(f.valor, 'MONEDA')}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
