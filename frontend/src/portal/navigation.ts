import type { AppRole, AuthUser } from '@/auth/AuthContext'
import { navItemsAdmin } from '@/portal/admin/catalogo'
import {
  Building2, Calculator, ClipboardList, Compass, CreditCard, Gauge, Landmark,
  LayoutDashboard, LineChart, Settings, Store, UserRound, Video, // Wallet, (CAJA OCULTA)
} from 'lucide-react'
import type { NavItem } from '@/portal/types'
import { esPasoTourInicial } from '@/portal/onboarding/pasos-tour'

const navItemsEmpresa: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', path: '/app/dashboard', icon: LayoutDashboard },
  { key: 'empresa', label: 'Mi Empresa', path: '/app/empresa', icon: Building2 },
  { key: 'financiero', label: 'Financiero', path: '/app/financiero', icon: LineChart },
  // CAJA OCULTA: ver la nota en routes/empresa.tsx para reactivarla.
  // { key: 'caja', label: 'Caja', path: '/app/caja', icon: Wallet },
  { key: 'indicadores', label: 'Indicadores', path: '/app/indicadores', icon: Gauge },
  { key: 'obligaciones', label: 'Obligaciones', path: '/app/obligaciones', icon: Landmark },
  { key: 'simulador', label: 'Simulador', path: '/app/simulador', icon: Calculator },
  { key: 'marketplace', label: 'Marketplace', path: '/app/marketplace', icon: Store },
  { key: 'marketplace-requests', label: 'Mis solicitudes', path: '/app/marketplace/solicitudes', icon: ClipboardList },
  { key: 'plan', label: 'Plan', path: '/app/plan', icon: CreditCard },
  { key: 'configuracion', label: 'Configuración', path: '/app/configuracion', icon: Settings },
  { key: 'tutoriales', label: 'Video Tutoriales', path: '/app/tutoriales', icon: Video },
]

const navItemsColaborador: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', path: '/app/dashboard', icon: LayoutDashboard },
  { key: 'perfil', label: 'Perfil profesional', path: '/app/perfil', icon: UserRound },
  { key: 'solicitudes', label: 'Solicitudes y citas', path: '/app/solicitudes', icon: ClipboardList },
  { key: 'configuracion', label: 'Configuración', path: '/app/configuracion', icon: Settings },
  { key: 'tutoriales', label: 'Video tutoriales', path: '/app/tutoriales', icon: Video },
]

export function assertNever(value: never): never {
  throw new Error(`Rol no soportado: ${String(value)}`)
}

export function navItemsParaUsuario(user: AuthUser, search: string, explorando = false): NavItem[] {
  if (user.role !== 'EMPRESA') return navItemsParaRol(user.role)
  const state = user.onboardingState ?? 'COMPLETADO'
  if (state === 'PENDIENTE_EMPRESA') {
    return [{ key: 'registrar-empresa', label: 'Registra tu empresa', path: '/app/empresa/registrar', icon: Building2 }]
  }
  if (state === 'PENDIENTE_TOUR') {
    // El recorrido inicial solo abre sus módulos (ver OnboardingGate): Plan, Caja o Configuración
    // devolverían al dashboard. El plan se escoge desde la tarjeta del recorrido.
    return navItemsEmpresa.filter((item) => esPasoTourInicial(item.path))
  }
  if (state === 'PENDIENTE_PLAN') {
    const tour = explorando || new URLSearchParams(search).get('tour') === '1'
    if (!tour) {
      return [
        { key: 'plan-ideal', label: 'Escoge tu plan ideal', path: '/app/onboarding/plan', icon: CreditCard },
        { key: 'modo-tour', label: 'Modo Tour', path: '/app/dashboard?tour=1&walkthrough=1&step=0', icon: Compass },
      ]
    }
    return navItemsEmpresa.map((item) => item.key === 'plan'
      ? { ...item, path: '/app/onboarding/plan' }
      : { ...item, path: `${item.path}?tour=1&browse=1` })
  }
  return navItemsParaRol(user.role)
}

export function navItemsParaRol(role: AppRole): NavItem[] {
  switch (role) {
    case 'EMPRESA': return navItemsEmpresa
    case 'COLABORADOR': return navItemsColaborador
    case 'ADMIN': return navItemsAdmin
    default: return assertNever(role)
  }
}
