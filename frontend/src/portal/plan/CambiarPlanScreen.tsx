import { useState } from 'react'
import { Check, Minus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatUSD } from '@/portal/financiero/formato'
import { COMPARATIVA_PLANES } from './catalogo'
import { CambiarPlanModal } from './CambiarPlanModal'
import { usePlanCatalog, type PlanCatalogView } from './usePlanCatalog'
import { useMySubscription } from './useMySubscription'
import { Migas } from '@/portal/components/Migas'
import { PlanBillingNotice } from './PlanBillingNotice'

const COLUMNAS: { key: 'esencial' | 'crecimiento' | 'corporativo'; nombre: string }[] = [
  { key: 'esencial', nombre: 'Esencial' },
  { key: 'crecimiento', nombre: 'Crecimiento' },
  { key: 'corporativo', nombre: 'Corporativo' },
]

export function CambiarPlanScreen() {
  const { planActivoCodigo } = usePortalData()
  const { subscription, billingMode, onboardingPlanCode, reload: reloadSubscription } = useMySubscription()
  const { planes: planesVigentes, loading, error } = usePlanCatalog()
  const [planSeleccionado, setPlanSeleccionado] = useState<Pick<PlanCatalogView, 'codigo' | 'nombre' | 'precio'> | null>(null)

  if (billingMode === 'SIMULATED' || billingMode === 'NO_SUBSCRIPTION') return (
    <div className="space-y-5">
      <div>
        <Migas etiqueta="Mi plan" actual="Cambiar plan" to="/app/plan" />
        <h1 className="mt-1.5 text-2xl font-bold text-ink-900">Cambiar plan</h1>
      </div>
      <PlanBillingNotice mode={billingMode} planCode={onboardingPlanCode} />
    </div>
  )
  if (billingMode === 'LOADING') return <p role="status" className="p-6 text-sm text-ink-600">Consultando tu estado de facturación…</p>
  if (billingMode === 'ERROR') return (
    <div role="alert" className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
      <p>No pudimos consultar tu estado de facturación.</p>
      <Button variant="outline" onClick={() => void reloadSubscription()}>Reintentar</Button>
    </div>
  )

  return (
    <div className="space-y-5">
      <div>
        <Migas etiqueta="Mi plan" actual="Cambiar plan" to="/app/plan" />
        <h1 className="mt-1.5 text-2xl font-bold text-ink-900">Cambiar plan</h1>
        <p className="mt-1 text-sm text-ink-700">El cambio se aplica en el siguiente ciclo de facturación.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {(loading ? [] : planesVigentes).map((plan) => {
          const esActual = plan.codigo === (subscription?.plan.codigo ?? planActivoCodigo)
          return (
            <div
              key={plan.codigo}
              className={`flex flex-col gap-2.5 rounded-xl border bg-card p-4.5 ${
                esActual ? 'border-navy-600' : plan.destacado ? 'border-navy-500' : 'border-line'
              }`}
            >
              {(esActual || plan.destacado) && (
                <span className="w-fit rounded-full bg-navy-100 px-2.5 py-0.5 text-[11px] font-bold text-navy-700">
                  {esActual ? 'Plan actual' : 'Más contratado'}
                </span>
              )}
              <h2 className="text-lg font-bold text-ink-900">{plan.nombre}</h2>
              <p className="font-display text-3xl font-bold text-ink-900">
                {formatUSD(plan.precio)}
                <span className="text-[13px] font-medium text-ink-500"> /mes</span>
              </p>
              <p className="text-[12.5px] text-ink-700">{plan.empresas}</p>
              <p className="text-[12.5px] text-ink-700">{plan.simulaciones}</p>
              <p className="text-[12.5px] text-ink-700">{plan.soporte}</p>
              <ul className="mt-1.5 space-y-1.5">
                {plan.beneficios.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-700">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-brand" aria-hidden="true" />
                    {b}
                  </li>
                ))}
              </ul>
              <Button
                variant="outline"
                className="mt-auto"
                disabled={esActual}
                onClick={() => setPlanSeleccionado(plan)}
              >
                {esActual ? 'Plan actual' : `Seleccionar ${plan.nombre}`}
              </Button>
            </div>
          )
        })}
      </div>
      {error && <p role="status" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">No pudimos cargar el catálogo de planes.</p>}

      <section className="overflow-hidden rounded-xl border border-line bg-card">
        <h2 className="border-b border-line-soft px-4.5 py-4 text-base font-semibold text-ink-900">
          Comparativa de módulos
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="bg-surface text-left text-ink-500">
                <th scope="col" className="px-4.5 py-2.5 text-[11px] font-semibold uppercase">
                  Módulo
                </th>
                {COLUMNAS.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase"
                  >
                    {col.nombre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARATIVA_PLANES.map((fila) => (
                <tr key={fila.modulo} className="border-t border-line-soft">
                  <td className="px-4.5 py-2.5 text-ink-900">{fila.modulo}</td>
                  {COLUMNAS.map((col) => (
                    <td key={col.key} className="px-2 py-2.5 text-center">
                      {fila[col.key] ? (
                        <Check className="mx-auto h-4 w-4 text-navy-600" aria-label="Incluido" />
                      ) : (
                        <Minus className="mx-auto h-4 w-4 text-ink-500/40" aria-label="No incluido" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {planSeleccionado && (
        <CambiarPlanModal plan={planSeleccionado} abierto onCerrar={() => setPlanSeleccionado(null)} />
      )}
    </div>
  )
}
