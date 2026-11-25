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
export type PlanCatalogView = PlanView & {
  codigo: PublicPlan['codigo']
  moduleCodes: string[]
  /** Máximo de empresas del plan según el servidor; null si no lo define. */
  limiteEmpresas: number | null
  /** Límites numéricos del catálogo (>= 999 = ilimitado), para los medidores de uso. */
  limits: Record<string, number>
}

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

export function planPublicoAVista(plan: PublicPlan): PlanCatalogView {
  const copyByCode = plan.codigo === 'ESENCIAL'
    ? copyPlanes[0]
    : plan.codigo === 'CRECIMIENTO'
      ? copyPlanes[1]
      : plan.codigo === 'CORPORATIVO'
        ? copyPlanes[2]
        : {
          nombre: plan.nombre,
          precio: 0,
          destacado: false,
          empresas: '',
          simulaciones: '',
          soporte: '',
          beneficios: [
            'Acceso a los módulos configurados para este plan',
            'Límites configurados según tu suscripción',
          ],
        }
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
    limiteEmpresas: plan.limits.EMPRESAS ?? null,
    limits: plan.limits as Record<string, number>,
  }
}

export function usePlanCatalog() {
  const [planes, setPlanes] = useState<PlanCatalogView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    loadPlanCatalog().then((data) => {
      if (active) setPlanes(data.map(planPublicoAVista))
    }).catch(() => {
      if (active) setError(true)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  return { planes, loading, error }
}
