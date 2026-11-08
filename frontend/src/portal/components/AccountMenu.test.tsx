import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/auth/AuthContext'
import { RequireAuth } from '@/auth/RequireAuth'
import { AccountMenu } from './AccountMenu'

vi.mock('@/api/public', () => ({
  getCurrentUser: vi.fn().mockResolvedValue({
    user: {
      user_id: 'user-1', role: 'EMPRESA', nombres: 'Ana', apellidos: 'Paz', correo: 'ana@example.org',
      telefono: null, pais: null, ciudad: null, mfa_habilitado: false,
    },
  }),
  logoutAccount: vi.fn().mockResolvedValue(undefined),
}))

describe('AccountMenu', () => {
  it('no sale del portal hasta que el servidor cerró la sesión', async () => {
    const { logoutAccount } = await import('@/api/public')
    let finish: () => void = () => {}
    vi.mocked(logoutAccount).mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/app/dashboard']}>
          <Routes>
            <Route path="/app/*" element={<RequireAuth><AccountMenu onClose={() => {}} /></RequireAuth>} />
            <Route path="/" element={<p>Portada pública</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    // Mientras el POST /auth/logout sigue en vuelo, navegar podría cancelarlo.
    expect(screen.queryByText('Portada pública')).not.toBeInTheDocument()
    expect(logoutAccount).toHaveBeenCalledTimes(1)
    finish()
    expect(await screen.findByText('Portada pública')).toBeInTheDocument()
  })

  it('cerrar sesión lleva a la portada, no al login del portal protegido', async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/app/dashboard']}>
          <Routes>
            <Route path="/app/*" element={<RequireAuth><AccountMenu onClose={() => {}} /></RequireAuth>} />
            <Route path="/login" element={<p>Pantalla de login</p>} />
            <Route path="/" element={<p>Portada pública</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }))
    expect(await screen.findByText('Portada pública')).toBeInTheDocument()
    expect(screen.queryByText('Pantalla de login')).not.toBeInTheDocument()
  })

  it('sin cierre voluntario, el portal sigue exigiendo login', async () => {
    const { getCurrentUser } = await import('@/api/public')
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error('401'))
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/app/dashboard']}>
          <Routes>
            <Route path="/app/*" element={<RequireAuth><p>Portal</p></RequireAuth>} />
            <Route path="/login" element={<p>Pantalla de login</p>} />
            <Route path="/" element={<p>Portada pública</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    )
    expect(await screen.findByText('Pantalla de login')).toBeInTheDocument()
  })
})
