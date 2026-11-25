import { useEffect, useState } from 'react'
import { getMyPayments, type PaymentHistoryRecord } from '@/api/public'
import { Card } from '@/portal/components/Card'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { TrendChart, UsageMeter } from '@/portal/viz'
import { limiteDe, pagosPorMes } from './uso-model'
import { AYUDA_PLAN } from './ayudas-campos'

/** Medidores de uso contra los límites del plan y pagos aprobados por mes. */
export function UsoYPagos({
  limites,
  empresas,
  simulacionesMes,
  habilitado,
}: {
  limites: Record<string, number> | null
  empresas: number
  simulacionesMes: number | null
  habilitado: boolean
}) {
  const [pagos, setPagos] = useState<PaymentHistoryRecord[] | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    getMyPayments()
      .then((rows) => { if (vigente) { setPagos(rows); setError(false) } })
      .catch(() => { if (vigente) setError(true) })
    return () => { vigente = false }
  }, [habilitado, intento])

  const limiteEmpresas = limites ? limiteDe(limites.EMPRESAS) : undefined
  const limiteSimulaciones = limites ? limiteDe(limites.SIMULACIONES_MENSUALES) : undefined
  const { periodos, montos } = pagosPorMes(pagos ?? [])

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Card as="section" padding="lg" aria-labelledby="uso-plan" className="flex flex-col gap-4">
        <div className="flex items-center gap-1.5">
          <h2 id="uso-plan" className="text-base font-semibold text-ink-900">Uso del plan</h2>
          <AyudaInfo tema="Uso del plan" texto={AYUDA_PLAN.uso} />
        </div>
        {limiteEmpresas === undefined && limiteSimulaciones === undefined ? (
          <p className="text-[13px] text-ink-500">Los límites aparecen cuando el catálogo de planes está disponible.</p>
        ) : (
          <>
            {limiteEmpresas !== undefined && <UsageMeter etiqueta="Empresas" usado={empresas} limite={limiteEmpresas} />}
            {limiteSimulaciones !== undefined && simulacionesMes !== null && (
              <UsageMeter etiqueta="Simulaciones este mes" usado={simulacionesMes} limite={limiteSimulaciones} />
            )}
          </>
        )}
      </Card>
      {periodos.length >= 2 ? (
        <TrendChart
          titulo="Pagos aprobados por mes"
          periodos={periodos}
          series={[{ id: 'pagos', nombre: 'Pagos', color: 'series-1', valores: montos }]}
          unidad="MONEDA"
          forma="barras"
          alto={180}
          error={error ? 'No pudimos cargar tus pagos.' : null}
          onReintentar={() => setIntento((n) => n + 1)}
        />
      ) : (
        <Card as="section" padding="lg" className="flex flex-col justify-center gap-1">
          <h2 className="text-base font-semibold text-ink-900">Pagos aprobados por mes</h2>
          {error ? (
            <p className="text-[13px] text-ink-500">
              No pudimos cargar tus pagos.{' '}
              <button type="button" className="font-semibold underline" onClick={() => setIntento((n) => n + 1)}>Reintentar carga de pagos</button>
            </p>
          ) : (
            <p className="text-[13px] text-ink-500">El gráfico aparece cuando tengas pagos en dos meses o más.</p>
          )}
        </Card>
      )}
    </div>
  )
}
