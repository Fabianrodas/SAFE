import { useEffect, useState } from 'react'
import { ApiRequestError } from '@/api/client'
import { getFinancialUsage, type FinancialUsage } from '@/api/finance'
import { getCompanySimulations } from '@/api/simulations'

type UsoDelPlan = FinancialUsage & { simulaciones: number | null }
type UsoResuelto = { estado: 'listo'; datos: UsoDelPlan } | { estado: 'error' }
type EstadoUso = UsoResuelto | { estado: 'inactivo' | 'cargando' }

/** Cuenta solo datos confirmados por la API. Un plan sin Simulador no tiene un contador de simulaciones. */
export function useUsoDelPlan(empresaId: string, habilitado: boolean): EstadoUso & { reintentar: () => void } {
  const [intento, setIntento] = useState(0)
  const [carga, setCarga] = useState<{ empresaId: string; intento: number; resultado: UsoResuelto } | null>(null)

  useEffect(() => {
    if (!habilitado) return
    let vigente = true
    const simulaciones = getCompanySimulations(empresaId, 1, 1).catch((error: unknown) => {
      if (error instanceof ApiRequestError && error.code === 'SIMULATION_MODULE_FORBIDDEN') return null
      throw error
    })

    void Promise.all([getFinancialUsage(empresaId), simulaciones])
      .then(([registros, simulaciones]) => {
        if (!vigente) return
        setCarga({
          empresaId, intento,
          resultado: {
            estado: 'listo',
            datos: {
              ...registros,
              simulaciones: simulaciones?.total ?? null,
            },
          },
        })
      })
      .catch(() => {
        if (vigente) setCarga({ empresaId, intento, resultado: { estado: 'error' } })
      })
    return () => { vigente = false }
  }, [empresaId, habilitado, intento])

  const reintentar = () => setIntento((valor) => valor + 1)
  if (!habilitado) return { estado: 'inactivo', reintentar }
  if (carga?.empresaId !== empresaId || carga.intento !== intento) return { estado: 'cargando', reintentar }
  return { ...carga.resultado, reintentar }
}
