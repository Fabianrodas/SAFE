import { ShieldCheck } from 'lucide-react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import type { CompanyDiagnostic } from '@/api/public'
import { FactorBars, Skeleton, formatMesLargo } from '@/portal/viz'
import { SEMAFORO_META } from '@/portal/viz/charts/semaforo-meta'
import { factoresDesdeDiagnostico } from './viz-model'
import { AYUDA_INDICADORES } from './ayudas-vistas'

/**
 * Salud financiera leída de `/diagnostic`. Ninguna pantalla calcula el puntaje:
 * con CALCULADO se muestra el número del backend; sin validar, solo el conteo por color.
 */
export function SaludFinancieraCard({
  diagnostico,
  cargando,
  error,
  onReintentar,
}: {
  diagnostico: CompanyDiagnostic | null
  cargando: boolean
  error: boolean
  onReintentar: () => void
}) {
  return (
    <section aria-labelledby="salud-titulo" className="rounded-xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 id="salud-titulo" className="text-[16px] font-semibold text-ink-900">Salud financiera</h2>
          <AyudaInfo tema="Salud financiera" texto={AYUDA_INDICADORES.salud} />
        </div>
        {diagnostico?.financial_record && (
          <span className="text-[13px] text-ink-500">Último periodo vigente: {formatMesLargo(diagnostico.financial_record.periodo)}</span>
        )}
      </div>

      {cargando ? (
        <div role="status" aria-label="Cargando salud financiera" className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <Skeleton alto={72} />
          <div className="flex flex-col gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} alto={14} />)}</div>
        </div>
      ) : error ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-brand/40 bg-amber-brand/10 p-3 text-sm text-ink-900">
          <span>No pudimos cargar el diagnóstico de salud financiera.</span>
          <button type="button" onClick={onReintentar} className="font-semibold underline">Reintentar</button>
        </div>
      ) : !diagnostico || diagnostico.status === 'NO_FINANCIAL_DATA' ? (
        <p className="mt-3 text-[14px] text-ink-500">Confirma un periodo financiero para ver la salud de la empresa.</p>
      ) : (
        <div className="mt-4 grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          {diagnostico.status === 'CALCULADO' && diagnostico.score !== null ? (
            <div className="flex flex-col gap-1">
              <span className="font-display text-[40px] font-semibold leading-none text-ink-900">{Math.round(Number(diagnostico.score))}</span>
              <span className="text-[16px] font-semibold text-ink-900">{diagnostico.score_label}</span>
              <span className="mt-1 inline-flex items-center gap-1 text-[12px] text-ink-500">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Metodología validada (versión {diagnostico.methodology.version})
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <ul className="grid grid-cols-3 gap-2" aria-label="Indicadores por estado">
                {([
                  ['verde', 'bg-emerald-brand'],
                  ['amarillo', 'bg-amber-brand'],
                  ['rojo', 'bg-destructive'],
                ] as const).map(([k, punto]) => (
                  <li key={k} className="flex flex-col gap-1 rounded-lg border border-line px-3 py-2.5">
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-500">
                      <span aria-hidden="true" className={`size-2 rounded-full ${punto}`} />
                      {SEMAFORO_META[k.toUpperCase() as 'VERDE'].etiqueta}
                    </span>
                    <span className="num font-display text-[26px] font-bold leading-none text-ink-900">{diagnostico.semaphore_counts[k]}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[12.5px] leading-relaxed text-ink-500">
                Puntaje pendiente de validación profesional · {diagnostico.coverage.available_indicators} de {diagnostico.coverage.total_indicators} indicadores con valor
                {diagnostico.semaphore_counts.no_disponible > 0 && ` · ${diagnostico.semaphore_counts.no_disponible} sin dato`}.
              </p>
            </div>
          )}
          <FactorBars factores={factoresDesdeDiagnostico(diagnostico)} />
        </div>
      )}
    </section>
  )
}
