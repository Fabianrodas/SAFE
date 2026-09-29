import { useEffect, useState } from 'react'
import { getPublicPlans, type PublicPlan } from '@/api/public'
import { planes as copyPlanes } from '@/lib/plans-data'

export type PlanView = {
  nombre: string
  precio: number
  destacado: boolean
  empresas: string
  simulaciones: string
  soporte: string
  beneficios: readonly string[]
}
export type PlanCatalogView = PlanView & { codigo: PublicPlan['codigo']; moduleCodes: string[] }

let planCatalogRequest: Promise<PublicPlan[]> | null = null

function loadPlanCatalog(): Promise<PublicPlan[]> {
  if (!planCatalogRequest) {
    planCatalogRequest = getPublicPlans().catch((error: unknown) => {
      planCatalogRequest = null
      throw error
    })
  }
  return planCatalogRequest
}

function toView(plan: PublicPlan): PlanCatalogView {
  const copyByCode = copyPlanes[
    plan.codigo === 'ESENCIAL' ? 0 : plan.codigo === 'CRECIMIENTO' ? 1 : 2
  ]
  const companyCount = plan.limits.EMPRESAS ?? 0
  const simulations = plan.limits.SIMULACIONES_MENSUALES ?? 0
  const support = plan.nivel_soporte === 'GENERAL'
    ? 'Soporte general'
    : plan.nivel_soporte === 'PRIORITARIO_DEDICADO'
      ? 'Soporte prioritario dedicado'
      : 'Soporte prioritario'
  return {
    ...copyByCode,
    nombre: plan.nombre,
    precio: Number(plan.precio_mensual),
    destacado: plan.destacado,
    empresas: `${companyCount} ${companyCount === 1 ? 'empresa' : 'empresas'}`,
    simulaciones: simulations >= 999 ? 'Simulaciones ilimitadas' : `${simulations} simulaciones / mes`,
    soporte: support,
    codigo: plan.codigo,
    moduleCodes: plan.modules,
  }
}

export function usePlanCatalog() {
  const [planes, setPlanes] = useState<PlanCatalogView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    loadPlanCatalog().then((data) => {
      if (active) setPlanes(data.map(toView))
    }).catch(() => {
      if (active) setError(true)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  return { planes, loading, error }
}
