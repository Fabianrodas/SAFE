import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AdminMfaSettings } from './AdminMfaSettings'

vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ logout: vi.fn() }) }))

function renderSettings(enabled: boolean) {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AdminMfaSettings enabled={enabled} />
    </MemoryRouter>,
  )
}

describe('seguridad MFA del administrador', () => {
  it('muestra el enrolamiento obligatorio cuando falta activar MFA', () => {
    renderSettings(false)

    expect(screen.getByText(/MFA es obligatorio/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Confirma tu contraseña actual')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Configurar 2FA' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Desactivar 2FA' })).not.toBeInTheDocument()
  })

  it('informa que MFA está activa sin permitir desactivarla', () => {
    renderSettings(true)

    expect(screen.getByText('Protegida con una aplicación TOTP.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desactivar 2FA' })).not.toBeInTheDocument()
  })
})
