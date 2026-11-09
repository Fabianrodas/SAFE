import { useEffect, useState } from 'react'
import { getCompanySimulations, getMyFinancialRecords } from '@/api/public'

export type UsoDelPlan = { registros: number; vigentes: number; simulaciones: number }

/** Uso real del plan para la empresa activa; `null` mientras carga o si está deshabilitado. */
export function useUsoDelPlan(empresaId: string, habilitado: boolean): UsoDelPlan | null {
  const [uso, setUso] = useState<{ empresaId: string; valor: UsoDelPlan } | null>(null)

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    Promise.all([
      getMyFinancialRecords().catch(() => []),
      getCompanySimulations(empresaId, 1, 1).then((page) => page.total).catch(() => 0),
    ]).then(([registros, simulaciones]) => {
      if (!vigente) return
      setUso({
        empresaId,
        valor: {
          registros: registros.length,
          vigentes: registros.filter((registro) => registro.estado === 'VIGENTE').length,
          simulaciones,
        },
      })
    })
    return () => { vigente = false }
  }, [empresaId, habilitado])

  return habilitado && uso?.empresaId === empresaId ? uso.valor : null
}
