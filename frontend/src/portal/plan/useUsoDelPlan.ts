import { useEffect, useState } from 'react'
import { getCompanySimulations, getMyFinancialRecords } from '@/api/public'
import { simulacionesDelMes } from './uso-model'

export type UsoDelPlan = { registros: number; vigentes: number; simulaciones: number; simulacionesMes: number }

// ponytail: cuenta las del mes entre las 50 más recientes (máximo de la API); si un plan
// llega a superar 50 simulaciones al mes, pedir un conteo mensual al backend.
const PAGINA_SIMULACIONES = 50

/** Uso real del plan para la empresa activa; `null` mientras carga o si está deshabilitado. */
export function useUsoDelPlan(empresaId: string, habilitado: boolean): UsoDelPlan | null {
  const [uso, setUso] = useState<{ empresaId: string; valor: UsoDelPlan } | null>(null)

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    Promise.all([
      getMyFinancialRecords().catch(() => []),
      getCompanySimulations(empresaId, 1, PAGINA_SIMULACIONES).catch(() => ({ items: [], total: 0 })),
    ]).then(([registros, simulaciones]) => {
      if (!vigente) return
      setUso({
        empresaId,
        valor: {
          registros: registros.length,
          vigentes: registros.filter((registro) => registro.estado === 'VIGENTE').length,
          simulaciones: simulaciones.total,
          simulacionesMes: simulacionesDelMes(simulaciones.items.map((s) => s.created_at), new Date()),
        },
      })
    })
    return () => { vigente = false }
  }, [empresaId, habilitado])

  return habilitado && uso?.empresaId === empresaId ? uso.valor : null
}
