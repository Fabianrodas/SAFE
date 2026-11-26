import type { CompanyOnboardingPlanCode } from '@/api/public'

export const PLANES_INICIO_MOCK: Array<{
  codigo: CompanyOnboardingPlanCode
  nombre: string
  precio: number
  resumen: string
}> = [
  { codigo: 'ESENCIAL', nombre: 'Esencial', precio: 29, resumen: 'Ordena la información financiera y tributaria de tu empresa.' },
  { codigo: 'CRECIMIENTO', nombre: 'Crecimiento', precio: 59, resumen: 'Agrega análisis avanzados y herramientas para tomar decisiones.' },
  { codigo: 'CORPORATIVO', nombre: 'Corporativo', precio: 119, resumen: 'Más capacidad y acompañamiento prioritario para tu operación.' },
]
