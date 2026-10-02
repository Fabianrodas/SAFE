import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminMfaRouteGuard } from './AdminMfaRouteGuard'

const mocks = vi.hoisted(() => ({
  user: {
    role: 'ADMIN' as 'ADMIN' | 'EMPRESA',
    mfaHabilitado: false,
    permissions: [] as string[],
  },
}))

vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))

function PathProbe() {
  const location = useLocation()
  return <output data-testid="path">{location.pathname}</output>
}

function RouteContent() {
  const location = useLocation()
  return (
    <span>
      {location.pathname === '/app/configuracion' ? 'enrolamiento' : 'contenido administrativo'}
    </span>
  )
}

function renderGuard(path: string) {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AdminMfaRouteGuard><RouteContent /></AdminMfaRouteGuard>
      <PathProbe />
    </MemoryRouter>,
  )
}

describe('AdminMfaRouteGuard', () => {
  beforeEach(() => {
    mocks.user = { role: 'ADMIN', mfaHabilitado: false, permissions: [] }
  })

  it('redirige la URL directa del portal a enrolamiento cuando falta MFA', async () => {
    renderGuard('/app/admin/usuarios')

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/app/configuracion'))
    expect(screen.queryByText('contenido administrativo')).not.toBeInTheDocument()
    expect(screen.getByText('enrolamiento')).toBeInTheDocument()
  })

  it('permite el enrolamiento propio y las rutas de una cuenta con MFA', () => {
    const setup = renderGuard('/app/configuracion')
    expect(screen.getByText('enrolamiento')).toBeInTheDocument()
    setup.unmount()

    mocks.user.mfaHabilitado = true
    mocks.user.permissions = ['ADMIN_ACCESS']
    renderGuard('/app/admin/usuarios')
    expect(screen.getByText('contenido administrativo')).toBeInTheDocument()
  })

  it('deniega rutas administrativas si la sesión carece de permiso base', () => {
    mocks.user.mfaHabilitado = true
    renderGuard('/app/admin/usuarios')

    expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso para acceder a administración.')
    expect(screen.queryByText('contenido administrativo')).not.toBeInTheDocument()
  })
})
