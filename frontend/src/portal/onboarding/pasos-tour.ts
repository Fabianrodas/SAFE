import type { CompanyOnboardingState } from '@/api/public'

export const PASOS_TOUR_EMPRESA = [
  { path: '/app/dashboard', titulo: 'Tu resumen financiero', texto: 'Aquí puedes revisar de un vistazo la salud financiera, los pendientes y los movimientos importantes de tu empresa.' },
  { path: '/app/empresa', titulo: 'La información de tu empresa', texto: 'En Mi Empresa encuentras el perfil que usarás como referencia en los análisis y obligaciones.' },
  { path: '/app/financiero', titulo: 'Estados financieros', texto: 'Carga y consulta los periodos financieros para entender cómo cambian los ingresos, gastos y resultados.' },
  { path: '/app/indicadores', titulo: 'Indicadores financieros', texto: 'Compara medidas de liquidez, solvencia, gestión y rentabilidad para detectar dónde poner atención.' },
  { path: '/app/obligaciones', titulo: 'Obligaciones y fechas', texto: 'Consulta las fechas tributarias que podrían aplicar a tu empresa y organiza recordatorios.' },
  { path: '/app/simulador', titulo: 'Prueba escenarios', texto: 'Explora cómo un cambio de ingresos o costos podría influir en el resultado de tu negocio.' },
  { path: '/app/marketplace', titulo: 'Encuentra profesionales', texto: 'Conoce especialistas que pueden acompañar a tu empresa y revisa sus servicios.' },
] as const

export function onboardingDestino(estado: CompanyOnboardingState | undefined): string {
  switch (estado) {
    case 'PENDIENTE_TOUR': return '/app/dashboard?walkthrough=first&step=0'
    case 'PENDIENTE_PLAN': return '/app/onboarding/plan'
    case 'PENDIENTE_EMPRESA': return '/app/empresa/registrar'
    default: return '/app/dashboard'
  }
}

export function puedeExplorarTour(pathname: string): boolean {
  return pathname.startsWith('/app/') &&
    !pathname.startsWith('/app/notificaciones') &&
    !pathname.startsWith('/app/alertas') &&
    !pathname.startsWith('/app/plan') &&
    !pathname.startsWith('/app/empresa/registrar')
}

export function esPasoTourInicial(pathname: string): boolean {
  return PASOS_TOUR_EMPRESA.some((paso) => paso.path === pathname)
}
