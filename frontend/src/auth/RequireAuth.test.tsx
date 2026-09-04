import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { AuthProvider, type AuthUser } from './AuthContext'
import { RequireAuth } from './RequireAuth'

const STORAGE_KEY = 'safe.auth.user'

const usuario: AuthUser = {
  role: 'EMPRESA',
  nombres: 'Ana',
  apellidos: 'Pérez',
  correo: 'ana@empresa.ec',
  telefono: '0999999999',
  pais: 'Ecuador',
  ciudad: 'Quito',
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
  it('manda al login cuando no hay sesión', () => {
    montar('/app/dashboard')

    expect(screen.getByText('pantalla de login')).toBeInTheDocument()
    expect(screen.queryByText('contenido privado')).not.toBeInTheDocument()
  })

  it('muestra el contenido cuando hay sesión', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(usuario))

    montar('/app/dashboard')

    expect(screen.getByText('contenido privado')).toBeInTheDocument()
  })

  it('no deja pasar con una sesión guardada inválida', () => {
    // Este guard es solo de UX: el backend vuelve a autorizar cada request.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ role: 'ADMIN' }))

    montar('/app/dashboard')

    expect(screen.getByText('pantalla de login')).toBeInTheDocument()
  })
})
