import { useState } from 'react'
import type { AdminDashboardMetrics } from '@/api/public'
import { RangeTabs, TrendChart } from '@/portal/viz'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_DASHBOARD_ADMIN } from './ayudas-campos'
import { mesesVisibles } from './resumen'

type Rango = '3' | '6' | '12'

const RANGOS: { id: Rango; etiqueta: string }[] = [
  { id: '3', etiqueta: '3 meses' },
  { id: '6', etiqueta: '6 meses' },
  { id: '12', etiqueta: '12 meses' },
]

/** Registros y suscripciones por mes, con el mismo gráfico de barras de Empresa. */
export function AdminPlatformChart({ monthly }: { monthly: AdminDashboardMetrics['monthly'] }) {
  const [rango, setRango] = useState<Rango>('6')
  const meses = mesesVisibles(monthly, Number(rango))

  return (
    <div className="mt-5">
      <TrendChart
        titulo="Resumen de la plataforma"
        descripcion="Cuentas nuevas y suscripciones iniciadas por mes."
        periodos={meses.map((m) => m.month)}
        series={[
          { id: 'registros', nombre: 'Registros', color: 'series-1', valores: meses.map((m) => m.registrations) },
          { id: 'suscripciones', nombre: 'Suscripciones', color: 'series-2', valores: meses.map((m) => m.subscriptions) },
        ]}
        unidad="NUMERO"
        forma="barras"
        alto={220}
        acciones={
          <div className="flex items-center gap-2">
            <AyudaInfo tema="Resumen de la plataforma" texto={AYUDA_DASHBOARD_ADMIN.resumen} />
            <RangeTabs etiqueta="Rango del resumen" opciones={RANGOS} valor={rango} onCambio={setRango} />
          </div>
        }
      />
    </div>
  )
}
