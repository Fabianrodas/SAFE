import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { PortalLayout } from './PortalLayout'

vi.mock('./PortalDataContext', () => ({
  usePortalData: () => ({
    isReadOnlyTour: true,
    companyContextUnavailable: false,
    companyContextLoading: false,
  }),
}))
vi.mock('./components/Sidebar', () => ({ Sidebar: () => <nav>Sidebar</nav> }))
vi.mock('./components/Topbar', () => ({ Topbar: () => <header>Topbar</header> }))
vi.mock('./components/MobileNavigationDrawer', () => ({ MobileNavigationDrawer: () => null }))
vi.mock('./configuracion/useTemaPreferencia', () => ({
  PORTAL_SHELL_ID: 'portal-shell',
  useTemaPreferencia: vi.fn(),
}))
vi.mock('./useModoGuiado', () => ({ useSincronizarModoGuiado: vi.fn() }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: null }) }))

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app" element={<PortalLayout />}>
          <Route path="configuracion" element={<p>Configuración interactiva</p>} />
          <Route path="dashboard" element={<p>Dashboard de muestra</p>} />
          <Route path="simulador" element={<p>Escenario de muestra interactivo</p>} />
          <Route path="empresa/registrar" element={<p>Registro de empresa</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('PortalLayout en modo Tour', () => {
  it('deja usar Configuración y mantiene el contenido de la empresa en solo lectura', () => {
    const { unmount } = renderAt('/app/configuracion')
    expect(screen.getByText('Configuración interactiva')).toBeInTheDocument()
    expect(screen.getByRole('main')).not.toHaveAttribute('inert')
    unmount()

    renderAt('/app/dashboard')
    expect(screen.getByRole('main')).toHaveAttribute('inert')
  })

  it('usa un aviso de tour legible cuando el portal está en modo oscuro', () => {
    renderAt('/app/dashboard')
    const aviso = screen.getByRole('status')
    expect(aviso).toHaveClass('dark:bg-card')
    expect(aviso).toHaveClass('dark:text-ink-900')
  })

  it('mantiene el aviso oscuro también durante el registro de empresa en modo Tour', () => {
    renderAt('/app/empresa/registrar')
    const aviso = screen.getByRole('status')
    expect(aviso).toHaveClass('dark:bg-card')
    expect(aviso).toHaveClass('dark:text-ink-900')
    expect(screen.getByText('Registro de empresa')).toBeInTheDocument()
  })

  it('permite abrir variables ficticias del simulador sin habilitar el resto del portal', () => {
    const { unmount } = renderAt('/app/simulador')
    expect(screen.getByText('Escenario de muestra interactivo')).toBeInTheDocument()
    expect(screen.getByRole('main')).not.toHaveAttribute('inert')
    unmount()

    renderAt('/app/dashboard')
    expect(screen.getByRole('main')).toHaveAttribute('inert')
  })
})
