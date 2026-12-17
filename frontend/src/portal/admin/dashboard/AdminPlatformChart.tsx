import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import type { AdminDashboardMetrics } from '@/api/public'
import { formatMesLargo, formatValor, RangeTabs, TrendChart } from '@/portal/viz'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AYUDA_DASHBOARD_ADMIN } from './ayudas-campos'
import { textoRangoDias } from '@/portal/vista/periodos'
import { acumular, lecturaResumen, mesesVisibles } from './resumen'

type Rango = '3' | '6' | '12'

const RANGOS: { id: Rango; etiqueta: string }[] = [
  { id: '3', etiqueta: '3 meses' },
  { id: '6', etiqueta: '6 meses' },
  { id: '12', etiqueta: '12 meses' },
]

function Lectura({ titulo, valor, detalle }: { titulo: string; valor: string; detalle: React.ReactNode }) {
  return (
    <div className="py-3.5 first:pt-0 last:pb-0">
      <dt className="text-[12.5px] font-semibold text-ink-700">{titulo}</dt>
      <dd className="mt-1">
        <span className="num block text-[24px] font-semibold leading-none text-ink-900">{valor}</span>
        <span className="mt-1.5 block text-[12.5px] leading-snug text-ink-500">{detalle}</span>
      </dd>
    </div>
  )
}

/**
 * Crecimiento de la plataforma: curva acumulada de cuentas y suscripciones (cuánto creció y
 * desde cuándo) y, al lado, las lecturas que la explican: este mes, conversión y mejor mes.
 */
export function AdminPlatformChart({ monthly, comparacion }: {
  monthly: AdminDashboardMetrics['monthly']
  comparacion?: AdminDashboardMetrics['comparisons'][number]
}) {
  const [rango, setRango] = useState<Rango>('12')
  const meses = mesesVisibles(monthly, Number(rango))
  const lectura = lecturaResumen(meses)
  const delta = comparacion && comparacion.registrations_previous !== null
    ? comparacion.registrations - comparacion.registrations_previous
    : null
  const Flecha = delta === null || delta === 0 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight

  return (
    <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2.2fr)_minmax(16rem,1fr)]">
      <TrendChart
        titulo="Crecimiento de la plataforma"
        descripcion="Cuentas nuevas y suscripciones pagadas confirmadas acumuladas en el periodo."
        periodos={meses.map((m) => m.month)}
        series={[
          { id: 'registros', nombre: 'Cuentas', color: 'series-1', valores: acumular(meses.map((m) => m.registrations)) },
          { id: 'pagadas', nombre: 'Pagadas', color: 'series-2', valores: acumular(meses.map((m) => m.paid_subscriptions)) },
        ]}
        unidad="NUMERO"
        forma="area"
        alto={240}
        acciones={
          <div className="flex items-center gap-2">
            <AyudaInfo tema="Crecimiento de la plataforma" texto={AYUDA_DASHBOARD_ADMIN.resumen} />
            <RangeTabs etiqueta="Rango del resumen" opciones={RANGOS} valor={rango} onCambio={setRango} />
          </div>
        }
      />
      <AdminCard className="flex flex-col p-5" role="region" aria-labelledby="lecturas-resumen-titulo">
        <h3 id="lecturas-resumen-titulo" className="text-[15px] font-semibold text-ink-900">Qué dice el periodo</h3>
        <dl className="mt-3 divide-y divide-line">
          <Lectura
            titulo={comparacion ? `Cuentas nuevas en ${textoRangoDias(comparacion.desde, comparacion.hasta)}` : 'Cuentas nuevas'}
            valor={formatValor(comparacion?.registrations ?? null, 'NUMERO')}
            detalle={delta === null ? 'Sin año anterior para comparar' : (
              <span className="inline-flex items-center gap-1">
                <Flecha className="size-3.5" aria-hidden="true" />
                {delta === 0 ? 'Igual que el año anterior' : `${delta > 0 ? '+' : '−'}${Math.abs(delta)} frente al año anterior`}
              </span>
            )}
          />
          <Lectura
            titulo="Conversión a suscripción"
            valor={lectura.conversion === null ? '—' : formatValor(lectura.conversion, 'PORCENTAJE')}
            detalle={`${lectura.conversionesPeriodo} pagos confirmados en los primeros 30 días de ${lectura.registrosPeriodo} cuentas Empresa con cohorte madura; periodo: ${lectura.pagadasPeriodo} pagadas, ${lectura.pruebasPeriodo} pruebas y ${lectura.simuladasPeriodo} simuladas`}
          />
          <Lectura
            titulo="Mes con más cuentas nuevas"
            valor={lectura.mejorMes ? formatValor(lectura.mejorMes.registrations, 'NUMERO') : '—'}
            detalle={lectura.mejorMes ? formatMesLargo(lectura.mejorMes.month) : 'Aún no hay registros en el periodo'}
          />
        </dl>
      </AdminCard>
    </div>
  )
}
