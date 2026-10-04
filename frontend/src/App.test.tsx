import { render, screen } from '@testing-library/react'
import { MemoryRouter, Outlet } from 'react-router-dom'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/auth/AuthContext'
import App from './App'

const auth: { user: AuthUser | null; isLoading: boolean } = { user: null, isLoading: false }

function Passthrough({ children }: { children: ReactNode }) {
  return <>{children}</>
}

vi.mock('@/auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/auth/AuthContext')>()),
  useAuth: () => ({ ...auth, login: vi.fn(), logout: vi.fn() }),
}))
vi.mock('@/portal/PortalLayout', () => ({
  PortalLayout: () => (
    <div data-testid="portal-layout">
      <Outlet />
    </div>
  ),
}))
vi.mock('@/portal/PortalDataContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/portal/PortalDataContext')>()),
  PortalDataProvider: Passthrough,
}))
vi.mock('@/auth/AdminMfaRouteGuard', () => ({ AdminMfaRouteGuard: Passthrough }))
vi.mock('@/portal/admin/AdminDataBoundary', () => ({ AdminDataBoundary: Passthrough }))
vi.mock('@/portal/dashboard/DashboardScreen', () => ({
  DashboardScreen: () => <h1>dashboard empresa</h1>,
}))
vi.mock('@/portal/colaborador/dashboard/CollaboratorDashboardScreen', () => ({
  CollaboratorDashboardScreen: () => <h1>dashboard colaborador</h1>,
}))
vi.mock('@/portal/plan/PlanScreen', () => ({ PlanScreen: () => <h1>pantalla plan</h1> }))
vi.mock('@/portal/admin/configuracion/AdminSettingsScreen', () => ({
  AdminSettingsScreen: () => <h1>configuracion admin</h1>,
}))

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

function asRole(role: AuthUser['role']) {
  auth.user = { role } as AuthUser
}

describe('App: enrutado', () => {
  beforeEach(() => {
    auth.user = null
    auth.isLoading = false
    // El checkbox de Radix del login mide su tamaño con ResizeObserver, que jsdom no trae.
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserverMock {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })

  it('muestra una página pública y actualiza el título del documento', async () => {
    renderAt('/terminos')
    expect(await screen.findByRole('heading', { name: 'Términos y Condiciones' })).toBeInTheDocument()
    expect(document.title).toBe('Términos y condiciones SAFE')
  })

  it('manda al login si no hay sesión en una ruta del portal', async () => {
    renderAt('/app/dashboard')
    expect(await screen.findByRole('heading', { name: 'Bienvenido de vuelta' })).toBeInTheDocument()
  })

  it('muestra la pantalla permitida dentro del shell del portal', async () => {
    asRole('EMPRESA')
    renderAt('/app/plan')
    expect(await screen.findByRole('heading', { name: 'pantalla plan' })).toBeInTheDocument()
    expect(screen.getByTestId('portal-layout')).toBeInTheDocument()
  })

  it('redirige al dashboard del rol cuando la ruta no está permitida', async () => {
    asRole('COLABORADOR')
    renderAt('/app/plan')
    expect(await screen.findByRole('heading', { name: 'dashboard colaborador' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'pantalla plan' })).not.toBeInTheDocument()
  })

  it('redirige al dashboard ante una ruta desconocida del portal', async () => {
    asRole('EMPRESA')
    renderAt('/app/no-existe')
    expect(await screen.findByRole('heading', { name: 'dashboard empresa' })).toBeInTheDocument()
  })

  it('resuelve la configuración según el rol', async () => {
    asRole('ADMIN')
    renderAt('/app/configuracion')
    expect(await screen.findByRole('heading', { name: 'configuracion admin' })).toBeInTheDocument()
  })
})
