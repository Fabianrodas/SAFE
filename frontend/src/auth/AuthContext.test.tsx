import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'

const { getCurrentUser, logoutAccount } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  logoutAccount: vi.fn(),
}))

vi.mock('@/api/public', () => ({ getCurrentUser, logoutAccount }))

import { ApiRequestError } from '@/api/client'
import { AuthProvider, useAuth, type AuthUser } from './AuthContext'

const usuarioValido: AuthUser = {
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

function Sonda() {
  const { user, isLoading, serviceUnavailable, login, logout, updateUser, toggleMfa } = useAuth()
  return (
    <div>
      <span data-testid="estado">{user ? `${user.iniciales}:${user.correo}` : 'sin-sesion'}</span>
      <span data-testid="loading">{isLoading ? 'cargando' : 'listo'}</span>
      <span data-testid="servicio">{serviceUnavailable ? 'caido' : 'ok'}</span>
      <span data-testid="mfa">{user?.mfaHabilitado ? 'mfa-on' : 'mfa-off'}</span>
      <button onClick={() => login(usuarioValido)}>entrar</button>
      <button onClick={() => void logout()}>salir</button>
      <button onClick={() => updateUser({ nombres: 'Beatriz', apellidos: 'Quiroz' })}>renombrar</button>
      <button onClick={() => toggleMfa()}>mfa</button>
    </div>
  )
}

function montar() {
  return render(
    <AuthProvider>
      <Sonda />
    </AuthProvider>,
  )
}

function estado() {
  return screen.getByTestId('estado').textContent
}

describe('AuthProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    getCurrentUser.mockReset().mockResolvedValue({ user: null })
    logoutAccount.mockReset().mockResolvedValue(undefined)
  })

  it('restaura la identidad preguntando al servidor', async () => {
    getCurrentUser.mockResolvedValue({
      user: {
        user_id: 'user-1',
        email: 'ana@empresa.ec',
        nombres: 'Ana',
        apellidos: 'Pérez',
        telefono: '0999999999',
        pais: 'Ecuador',
        ciudad: 'Quito',
        role: 'EMPRESA',
        mfa_enabled: false,
        collaborator_id: null,
      },
    })
    montar()

    await waitFor(() => expect(estado()).toBe('AP:ana@empresa.ec'))
    expect(getCurrentUser).toHaveBeenCalledOnce()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('no crea una sesión local si /me falla', async () => {
    getCurrentUser.mockRejectedValue(new Error('UNAUTHENTICATED'))
    montar()

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))
    expect(estado()).toBe('sin-sesion')
    expect(localStorage.length).toBe(0)
  })

  it('solo mantiene identidad en memoria y llama al servidor al cerrar sesión', async () => {
    montar()
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))

    act(() => screen.getByText('entrar').click())
    expect(estado()).toBe('AP:ana@empresa.ec')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)

    await act(async () => screen.getByText('salir').click())
    expect(logoutAccount).toHaveBeenCalledOnce()
    expect(estado()).toBe('sin-sesion')
  })

  it('oculta el portal y permite reintentar cuando el servidor no confirma el cierre', async () => {
    logoutAccount.mockRejectedValueOnce(new ApiRequestError('caído', 'DATABASE_UNAVAILABLE', 503))
    montar()
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))
    act(() => screen.getByText('entrar').click())

    await act(async () => screen.getByText('salir').click())
    expect(screen.queryByTestId('estado')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos confirmar el cierre de sesión')

    await act(async () => screen.getByRole('button', { name: 'Reintentar cierre de sesión' }).click())
    expect(logoutAccount).toHaveBeenCalledTimes(2)
    expect(estado()).toBe('sin-sesion')
  })

  it('trata una sesión ya revocada como un cierre confirmado', async () => {
    logoutAccount.mockRejectedValueOnce(new ApiRequestError('sesión revocada', 'UNAUTHENTICATED', 401))
    montar()
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))
    act(() => screen.getByText('entrar').click())

    await act(async () => screen.getByText('salir').click())
    expect(estado()).toBe('sin-sesion')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('recalcula iniciales y conserva MFA solo en el estado actual', async () => {
    montar()
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))
    act(() => screen.getByText('entrar').click())
    act(() => screen.getByText('renombrar').click())
    expect(estado()).toBe('BQ:ana@empresa.ec')
    act(() => screen.getByText('mfa').click())
    expect(screen.getByTestId('mfa')).toHaveTextContent('mfa-on')
    expect(localStorage.length).toBe(0)
  })

  it('ignora cualquier usuario serializado manipulable', async () => {
    localStorage.setItem('safe.auth.user', JSON.stringify({ role: 'ADMIN', correo: 'root@safe.ec' }))
    getCurrentUser.mockRejectedValue(new Error('UNAUTHENTICATED'))
    montar()

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))
    expect(estado()).toBe('sin-sesion')
  })

  it('distingue un 503 de «sin sesión»', async () => {
    getCurrentUser.mockRejectedValue(new ApiRequestError('caído', 'DATABASE_UNAVAILABLE', 503))
    montar()

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))
    expect(screen.getByTestId('servicio')).toHaveTextContent('caido')
  })

  it('un 401 sigue siendo «sin sesión»', async () => {
    getCurrentUser.mockRejectedValue(new ApiRequestError('no', 'UNAUTHENTICATED', 401))
    montar()

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('listo'))
    expect(screen.getByTestId('servicio')).toHaveTextContent('ok')
    expect(estado()).toBe('sin-sesion')
  })
})
