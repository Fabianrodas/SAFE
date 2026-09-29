import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }))
vi.mock('@/api/public', () => ({ getCurrentUser }))

import { AuthProvider, type AuthUser } from './AuthContext'
import { RequireAuth } from './RequireAuth'

const usuario: AuthUser = {
  role: 'EMPRESA',
  nombres: 'Ana',
  apellidos: 'Pérez',
  correo: 'ana@empresa.ec',
  telefono: '',
  pais: '',
  ciudad: '',
  iniciales: 'AP',
  mfaHabilitado: false,
}

function montar(ruta: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/login" element={<p>pantalla de login</p>} />
          <Route
            path="/app/dashboard"
            element={
              <RequireAuth>
                <p>contenido privado</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
}

describe('RequireAuth', () => {
  beforeEach(() => {
    localStorage.clear()
    getCurrentUser.mockReset().mockResolvedValue({ user: null })
  })

  it('espera la respuesta del servidor antes de decidir el redirect', async () => {
    let resolveSession!: (value: { user: null }) => void
    getCurrentUser.mockImplementation(
      () => new Promise((resolve) => { resolveSession = resolve }),
    )
    montar('/app/dashboard')

    expect(screen.getByRole('status')).toBeInTheDocument()
    resolveSession({ user: null })
    await waitFor(() => expect(screen.getByText('pantalla de login')).toBeInTheDocument())
    expect(screen.queryByText('contenido privado')).not.toBeInTheDocument()
  })

  it('muestra contenido privado solo si /me devuelve una sesión', async () => {
    getCurrentUser.mockResolvedValue({ user: {
      user_id: 'user-1',
      email: usuario.correo,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      telefono: '',
      pais: '',
      ciudad: '',
      role: usuario.role,
      mfa_enabled: false,
      collaborator_id: null,
    } })
    montar('/app/dashboard')
    await waitFor(() => expect(screen.getByText('contenido privado')).toBeInTheDocument())
  })

  it('ignora una identidad falsificada en localStorage', async () => {
    localStorage.setItem('safe.auth.user', JSON.stringify(usuario))
    getCurrentUser.mockResolvedValue({ user: null })
    montar('/app/dashboard')
    await waitFor(() => expect(screen.getByText('pantalla de login')).toBeInTheDocument())
    expect(screen.queryByText('contenido privado')).not.toBeInTheDocument()
  })
})
