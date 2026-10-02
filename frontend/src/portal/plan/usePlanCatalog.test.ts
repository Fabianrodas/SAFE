import { describe, expect, it } from 'vitest'
import type { PublicPlan } from '@/api/public'
import { planPublicoAVista } from './usePlanCatalog'

const planPersonalizado: PublicPlan = {
  codigo: 'ANALITICA',
  nombre: 'Plan Analítica',
  descripcion: 'Plan creado desde administración',
  precio_mensual: '39.00',
  moneda: 'USD',
  dias_prueba: 5,
  nivel_soporte: 'PRIORITARIO',
  destacado: false,
  limits: { EMPRESAS: 4, SIMULACIONES_MENSUALES: 22 },
  modules: ['EMPRESAS', 'FINANZAS'],
}

describe('public plan catalog mapping', () => {
  it('renders backend-created plan codes without borrowing another plan benefits', () => {
    const view = planPublicoAVista(planPersonalizado)

    expect(view).toMatchObject({
      codigo: 'ANALITICA',
      nombre: 'Plan Analítica',
      precio: 39,
      empresas: '4 empresas',
      simulaciones: '22 simulaciones / mes',
      soporte: 'Soporte prioritario',
      moduleCodes: ['EMPRESAS', 'FINANZAS'],
    })
    expect(view.beneficios).toEqual([
      'Acceso a los módulos configurados para este plan',
      'Límites configurados según tu suscripción',
    ])
  })
})
