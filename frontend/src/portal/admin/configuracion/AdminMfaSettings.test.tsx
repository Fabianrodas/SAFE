import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { setupMfa } from '@/api/public'
import { AdminMfaSettings } from './AdminMfaSettings'

vi.mock('@/api/public', () => ({ setupMfa: vi.fn(), enableMfa: vi.fn(), disableMfa: vi.fn() }))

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

  it('muestra el QR y permite revelar la clave manual tras configurar MFA', async () => {
    vi.mocked(setupMfa).mockResolvedValue({
      secret: 'JBSWY3DPEHPK3PXP',
      otpauth_uri: 'otpauth://totp/SAFE:admin%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=SAFE&algorithm=SHA1&digits=6&period=30',
    })
    renderSettings(false)
    fireEvent.change(screen.getByLabelText('Confirma tu contraseña actual'), { target: { value: 'CurrentPass123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Configurar 2FA' }))
    await waitFor(() => expect(setupMfa).toHaveBeenCalledWith('CurrentPass123!'))
    expect(await screen.findByTitle('Código QR para configurar SAFE en la aplicación autenticadora')).toBeInTheDocument()
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).not.toBeVisible()
    fireEvent.click(screen.getByText('No puedo escanear el QR'))
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Desactivar 2FA' })).not.toBeInTheDocument()
  })

  it('informa que MFA está activa sin permitir desactivarla', () => {
    renderSettings(true)

    expect(screen.getByText('Protegida con una aplicación TOTP.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desactivar 2FA' })).not.toBeInTheDocument()
  })
})
