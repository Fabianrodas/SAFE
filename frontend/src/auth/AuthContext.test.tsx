import { describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'

import { AuthProvider, useAuth, type AuthUser } from './AuthContext'

const STORAGE_KEY = 'safe.auth.user'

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
  const { user, login, logout, updateUser, toggleMfa } = useAuth()
  return (
    <div>
      <span data-testid="estado">{user ? `${user.iniciales}:${user.correo}` : 'sin-sesion'}</span>
      <span data-testid="mfa">{user?.mfaHabilitado ? 'mfa-on' : 'mfa-off'}</span>
      <button onClick={() => login(usuarioValido)}>entrar</button>
      <button onClick={() => logout()}>salir</button>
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
  it('arranca sin sesión cuando el almacenamiento está vacío', () => {
    montar()
    expect(estado()).toBe('sin-sesion')
  })

  it('restaura una sesión guardada completa', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(usuarioValido))
    montar()
    expect(estado()).toBe('AP:ana@empresa.ec')
  })

  it('persiste la sesión al iniciar y la borra al salir', () => {
    montar()

    act(() => screen.getByText('entrar').click())
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')).toMatchObject({
      correo: 'ana@empresa.ec',
    })

    act(() => screen.getByText('salir').click())
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(estado()).toBe('sin-sesion')
  })

  it('recalcula las iniciales cuando cambia el nombre', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(usuarioValido))
    montar()

    act(() => screen.getByText('renombrar').click())

    expect(estado()).toBe('BQ:ana@empresa.ec')
  })

  it('alterna MFA sin perder el resto de la sesión', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(usuarioValido))
    montar()

    act(() => screen.getByText('mfa').click())

    expect(screen.getByTestId('mfa').textContent).toBe('mfa-on')
    expect(estado()).toBe('AP:ana@empresa.ec')
  })
})

describe('sesión guardada inválida', () => {
  // El almacenamiento del navegador es manipulable: cualquier forma inesperada
  // debe descartarse en vez de propagarse como una sesión a medias.
  const casos: Array<[string, string]> = [
    ['json corrupto', '{no-es-json'],
    ['objeto vacío', '{}'],
    ['rol desconocido', JSON.stringify({ ...usuarioValido, role: 'SUPERADMIN' })],
    ['sin apellidos', JSON.stringify({ ...usuarioValido, apellidos: '   ' })],
    ['sin correo', JSON.stringify({ ...usuarioValido, correo: '' })],
    ['mfa no booleano', JSON.stringify({ ...usuarioValido, mfaHabilitado: 'si' })],
    ['formato anterior sin nombres/apellidos', JSON.stringify({ role: 'EMPRESA', nombre: 'Ana' })],
    ['no es objeto', JSON.stringify('ana')],
  ]

  it.each(casos)('descarta %s', (_caso, contenido) => {
    localStorage.setItem(STORAGE_KEY, contenido)
    montar()
    expect(estado()).toBe('sin-sesion')
  })
})
