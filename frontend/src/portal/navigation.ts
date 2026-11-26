import type { AppRole, AuthUser } from '@/auth/AuthContext'
import { navItemsColaborador, navItemsEmpresa } from '@/portal/data/semilla-portal'
import { navItemsAdmin } from '@/portal/admin/catalogo'
import { Building2, Compass, CreditCard } from 'lucide-react'
import type { NavItem } from '@/portal/types'

export function assertNever(value: never): never {
  throw new Error(`Rol no soportado: ${String(value)}`)
}

export function navItemsParaUsuario(user: AuthUser, search: string, explorando = false): NavItem[] {
  if (user.role !== 'EMPRESA') return navItemsParaRol(user.role)
  const state = user.onboardingState ?? 'COMPLETADO'
  if (state === 'PENDIENTE_EMPRESA') {
    return [{ key: 'registrar-empresa', label: 'Registra tu empresa', path: '/app/empresa/registrar', icon: Building2 }]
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
