import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import seed from '../data/semilla.json'
import { AdminSettingsScreen } from './AdminSettingsScreen'

const mocks = vi.hoisted(() => ({
  user: { role: 'ADMIN' as const, mfaHabilitado: false },
  data: {} as typeof seed,
  updateSettings: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, logout: mocks.logout }) }))
vi.mock('@/portal/admin/data/AdminDataContext', () => ({
  useAdminData: () => ({ data: mocks.data, updateSettings: mocks.updateSettings }),
}))

function renderSettings() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AdminSettingsScreen />
    </MemoryRouter>,
  )
}

describe('AdminSettingsScreen', () => {
  beforeEach(() => {
    mocks.user.mfaHabilitado = false
    mocks.data = seed
    mocks.updateSettings.mockReset()
  })

  it('limita la pantalla de cuenta ADMIN sin MFA al enrolamiento propio', () => {
    renderSettings()

    expect(screen.getByRole('heading', { name: 'Protege tu cuenta administrativa' })).toBeInTheDocument()
    expect(screen.getByText('MFA es obligatorio para administradores')).toBeInTheDocument()
    expect(screen.queryByText('Política de contraseñas fuertes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar cuenta' })).not.toBeInTheDocument()
  })

  it('reemplaza la política global simulada por el estado MFA de la cuenta', () => {
    mocks.user.mfaHabilitado = true
    renderSettings()

    expect(screen.getByText('MFA es obligatorio para administradores')).toBeInTheDocument()
    expect(screen.getByText('Protegida con una aplicación TOTP.')).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'MFA para administradores' })).not.toBeInTheDocument()
  })
})
