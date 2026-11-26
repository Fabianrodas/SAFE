import type { CompanyOnboardingState } from '@/api/public'

export type PasoTour = { path: string; titulo: string; texto: string; puntos: readonly string[] }

export const PASOS_TOUR_EMPRESA: readonly PasoTour[] = [
  {
    path: '/app/dashboard',
    titulo: 'Tu resumen financiero',
    texto: 'Aquí puedes revisar de un vistazo la salud financiera, los pendientes y los movimientos importantes de tu empresa.',
    puntos: ['Las tarjetas superiores muestran ingresos, utilidad y capital de trabajo con su variación.', 'El aviso rojo te alerta de obligaciones vencidas.', 'Desempeño financiero explica qué cambió mes a mes.'],
  },
  {
    path: '/app/empresa',
    titulo: 'La información de tu empresa',
    texto: 'En Mi Empresa encuentras el perfil que usarás como referencia en los análisis y obligaciones.',
    puntos: ['Datos tributarios y de contacto en un solo lugar.', 'El tamaño y la actividad deciden qué obligaciones te aplican.'],
  },
  {
    path: '/app/financiero',
    titulo: 'Estados financieros',
    texto: 'Carga y consulta los periodos financieros para entender cómo cambian los ingresos, gastos y resultados.',
    puntos: ['Cada mes es un periodo; puedes guardarlo como borrador y finalizarlo después.', 'Compara dos periodos para ver qué cuentas se movieron.'],
  },
  {
    path: '/app/indicadores',
    titulo: 'Indicadores financieros',
    texto: 'Compara medidas de liquidez, solvencia, gestión y rentabilidad para detectar dónde poner atención.',
    puntos: ['El semáforo resume cuántos indicadores están saludables, en atención o en riesgo.', '"Qué atender" ordena lo urgente y sugiere a quién consultar.'],
  },
  {
    path: '/app/obligaciones',
    titulo: 'Obligaciones y fechas',
    texto: 'Consulta las fechas tributarias que podrían aplicar a tu empresa y organiza recordatorios.',
    puntos: ['El calendario marca vencidas, próximas y cumplidas.', 'Cada obligación muestra cuánto falta y un monto estimado.'],
  },
  {
    path: '/app/simulador',
    titulo: 'Prueba escenarios',
    texto: 'Explora cómo un cambio de ingresos o costos podría influir en el resultado de tu negocio.',
    puntos: ['Elige un escenario, ajusta las variables y mira el impacto neto.', 'El historial guarda tus simulaciones para compararlas.'],
  },
  {
    path: '/app/marketplace',
    titulo: 'Encuentra profesionales',
    texto: 'Conoce especialistas que pueden acompañar a tu empresa y revisa sus servicios.',
    puntos: ['Filtra por especialidad, calificación, modalidad o tarifa.', 'Mis solicitudes sigue el estado de cada contacto.'],
  },
]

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

/** Índice del módulo del recorrido al que pertenece la ruta (incluye subrutas), o -1. */
export function indicePasoDeRuta(pathname: string): number {
  return PASOS_TOUR_EMPRESA.findIndex((paso) => pathname === paso.path || pathname.startsWith(`${paso.path}/`))
}
