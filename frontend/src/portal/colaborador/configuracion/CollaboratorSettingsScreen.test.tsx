import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCollaboratorNotificationPreferences,
  updateCollaboratorNotificationPreference,
  getAccountPreferences,
  updateAccountPreferences,
  changePassword,
  setupMfa,
  enableMfa,
  disableMfa,
  type CollaboratorNotificationPreferences,
} from '@/api/public'
import { CollaboratorSettingsScreen } from './CollaboratorSettingsScreen'
import { ApiRequestError } from '@/api/client'

const mocks = vi.hoisted(() => ({
  user: {
    userId: 'collaborator-a', role: 'COLABORADOR', nombres: 'Ana', apellidos: 'Paz',
    correo: 'ana@example.org', mfaHabilitado: false as boolean,
  },
  updateMode: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, toggleMfa: vi.fn(), logout: mocks.logout }) }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false }, actualizarPreferencia: mocks.updateMode }),
}))
vi.mock('@/api/public', () => ({
  getCollaboratorNotificationPreferences: vi.fn(),
  updateCollaboratorNotificationPreference: vi.fn(),
  getAccountPreferences: vi.fn(),
  updateAccountPreferences: vi.fn(),
  changePassword: vi.fn(),
  setupMfa: vi.fn(),
  enableMfa: vi.fn(),
  disableMfa: vi.fn(),
}))
vi.mock('@/portal/configuracion/AccountDataExport', () => ({
  AccountDataExport: () => <button type="button">Exportar mis datos</button>,
}))
vi.mock('@/portal/configuracion/SolicitudEliminacionCuenta', () => ({
  SolicitudEliminacionCuenta: () => <div data-testid="solicitud-eliminacion" />,
}))

const serverPreferences: CollaboratorNotificationPreferences = {
  items: [
    { categoria: 'NEW_REQUEST', correo_activo: true, frecuencia: 'INMEDIATA' },
    { categoria: 'NEW_REVIEW', correo_activo: false, frecuencia: 'MENSUAL' },
  ],
}

function renderSettings() {
  return render(<MemoryRouter><CollaboratorSettingsScreen /></MemoryRouter>)
}

describe('collaborator notification settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user.mfaHabilitado = false
    vi.mocked(getCollaboratorNotificationPreferences).mockResolvedValue(serverPreferences)
    vi.mocked(getAccountPreferences).mockResolvedValue({
      notificaciones_internas: true,
      notificaciones_correo: true,
      recordatorios_tributarios: true,
      notificaciones_contacto: true,
      notificaciones_suscripcion: true,
      frecuencia_resumen: 'SEMANAL',
      modo_guiado: false,
    })
    vi.mocked(updateAccountPreferences).mockResolvedValue({
      notificaciones_internas: true,
      notificaciones_correo: true,
      recordatorios_tributarios: true,
      notificaciones_contacto: true,
      notificaciones_suscripcion: true,
      frecuencia_resumen: 'SEMANAL',
      modo_guiado: true,
    })
  })

  it('renders server values and persists a changed email preference', async () => {
    vi.mocked(updateCollaboratorNotificationPreference).mockResolvedValue({
      categoria: 'NEW_REQUEST', correo_activo: false, frecuencia: 'INMEDIATA',
    })
    renderSettings()
    expect(screen.getAllByText(/Autenticaci.n en dos pasos \(2FA\)/)).toHaveLength(1)
    const emailToggle = await screen.findByRole('switch', { name: 'Correo: Nuevas solicitudes de citas' })
    expect(emailToggle).toHaveAttribute('aria-checked', 'true')
    expect(getCollaboratorNotificationPreferences).toHaveBeenCalledTimes(1)

    fireEvent.click(emailToggle)
    await waitFor(() => expect(updateCollaboratorNotificationPreference).toHaveBeenCalledWith(
      'NEW_REQUEST', { correo_activo: false },
    ))
    await waitFor(() => expect(emailToggle).toHaveAttribute('aria-checked', 'false'))
    expect(screen.getByRole('switch', { name: 'Correo: Nuevas valoraciones' }))
      .toHaveAttribute('aria-checked', 'false')
  })

  it('disables every category while a preference change is saving', async () => {
    let resolveUpdate!: (value: CollaboratorNotificationPreferences['items'][number]) => void
    const pendingUpdate = new Promise<CollaboratorNotificationPreferences['items'][number]>(
      (resolve) => { resolveUpdate = resolve },
    )
    vi.mocked(updateCollaboratorNotificationPreference).mockReturnValue(pendingUpdate)
    renderSettings()
    const requestToggle = await screen.findByRole('switch', {
      name: 'Correo: Nuevas solicitudes de citas',
    })
    const reviewFrequency = await screen.findByRole('combobox', {
      name: 'Frecuencia: Nuevas valoraciones',
    })

    fireEvent.click(requestToggle)

    try {
      await waitFor(() => expect(requestToggle).toBeDisabled())
      expect(reviewFrequency).toBeDisabled()
    } finally {
      resolveUpdate({ categoria: 'NEW_REQUEST', correo_activo: false, frecuencia: 'INMEDIATA' })
    }
  })

  it('shows a retry action instead of seed values when loading fails', async () => {
    vi.mocked(getCollaboratorNotificationPreferences)
      .mockRejectedValueOnce(new Error('Servicio temporalmente no disponible.'))
      .mockResolvedValueOnce(serverPreferences)
    renderSettings()
    expect(await screen.findByRole('alert')).toHaveTextContent('Servicio temporalmente no disponible.')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('switch', { name: 'Correo: Nuevas solicitudes de citas' }))
      .toHaveAttribute('aria-checked', 'true')
    expect(getCollaboratorNotificationPreferences).toHaveBeenCalledTimes(2)
  })

  it('loads and persists guided mode through the account preferences API', async () => {
    renderSettings()
    const guidedMode = await screen.findByRole('switch', { name: 'Modo guiado' })
    await waitFor(() => expect(guidedMode).toBeEnabled())
    expect(guidedMode).toHaveAttribute('aria-checked', 'false')
    expect(getAccountPreferences).toHaveBeenCalledOnce()

    fireEvent.click(guidedMode)
    await waitFor(() => expect(updateAccountPreferences).toHaveBeenCalledWith({ modo_guiado: true }))
    await waitFor(() => expect(guidedMode).toHaveAttribute('aria-checked', 'true'))
  })

  it('changes password through the server and ends the current session', async () => {
    vi.mocked(changePassword).mockResolvedValue(undefined)
    renderSettings()

    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'CurrentPass123!' } })
    fireEvent.change(screen.getByLabelText('Contraseña nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.change(screen.getByLabelText('Confirma contraseña nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

    await waitFor(() => expect(changePassword).toHaveBeenCalledWith('CurrentPass123!', 'NewPassword123!'))
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce())
  })

  it('announces a rejected password change as an error and keeps the session active', async () => {
    vi.mocked(changePassword).mockRejectedValue(new Error('La contrase\u00f1a actual no es correcta.'))
    renderSettings()

    fireEvent.change(screen.getByLabelText('Contrase\u00f1a actual'), { target: { value: 'IncorrectPass123!' } })
    fireEvent.change(screen.getByLabelText('Contrase\u00f1a nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.change(screen.getByLabelText('Confirma contrase\u00f1a nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contrase\u00f1a' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('La contrase\u00f1a actual no es correcta.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(mocks.logout).not.toHaveBeenCalled()
  })

  it('enables MFA only after server setup and a valid six digit code', async () => {
    vi.mocked(setupMfa).mockResolvedValue({ secret: 'totp-secret', otpauth_uri: 'otpauth://totp/SAFE?secret=totp-secret&issuer=SAFE' })
    vi.mocked(enableMfa).mockResolvedValue(undefined)
    renderSettings()

    fireEvent.change(await screen.findByLabelText('Confirma tu contraseña actual'), {
      target: { value: 'CurrentPass123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Configurar 2FA' }))
    expect(await screen.findByRole('img', { name: 'Código QR para configurar SAFE en la aplicación autenticadora' })).toBeInTheDocument()
    expect(screen.getByText('totp-secret')).not.toBeVisible()
    fireEvent.click(screen.getByText('No puedo escanear el QR'))
    expect(screen.getByText('totp-secret')).toBeVisible()
    fireEvent.change(screen.getByLabelText('Código de autenticación'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Activar y volver a iniciar sesión' }))

    await waitFor(() => expect(enableMfa).toHaveBeenCalledWith('123456'))
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce())
  })

  it('requires the current password and TOTP code to disable MFA', async () => {
    mocks.user.mfaHabilitado = true
    vi.mocked(disableMfa).mockResolvedValue(undefined)
    renderSettings()

    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar 2FA' }))
    fireEvent.change(screen.getByLabelText('Código de autenticación'), { target: { value: '654321' } })
    fireEvent.change(screen.getByLabelText('Contraseña actual para desactivar 2FA'), {
      target: { value: 'CurrentPass123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar y volver a iniciar sesión' }))

    await waitFor(() => expect(disableMfa).toHaveBeenCalledWith('654321', 'CurrentPass123!'))
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce())
  })

  it('rolls back guided mode and reports a failed save', async () => {
    vi.mocked(updateAccountPreferences).mockRejectedValueOnce(new Error('No se pudo guardar.'))
    renderSettings()
    const toggle = await screen.findByRole('switch', { name: 'Modo guiado' })
    await waitFor(() => expect(toggle).toBeEnabled())
    fireEvent.click(toggle)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar.')
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(mocks.updateMode).toHaveBeenLastCalledWith('modoGuiado', false)
  })

  it('does not submit invalid new passwords', async () => {
    renderSettings()
    fireEvent.change(screen.getByLabelText('Contrase\u00f1a actual'), { target: { value: 'CurrentPass123!' } })
    fireEvent.change(screen.getByLabelText('Contrase\u00f1a nueva'), { target: { value: 'short' } })
    fireEvent.change(screen.getByLabelText('Confirma contrase\u00f1a nueva'), { target: { value: 'short' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contrase\u00f1a' }))
    expect(changePassword).not.toHaveBeenCalled()
    expect(mocks.logout).not.toHaveBeenCalled()
  })

  it('offers the account export and the reviewable deletion request', () => {
    renderSettings()
    expect(screen.getByRole('button', { name: 'Exportar mis datos' })).toBeEnabled()
    expect(screen.getByTestId('solicitud-eliminacion')).toBeInTheDocument()
    expect(screen.queryByText(/PROD-13/)).not.toBeInTheDocument()
  })

  it('requires exactly six digits and preserves the MFA setup when confirmation fails', async () => {
    vi.mocked(setupMfa).mockResolvedValue({ secret: 'totp-secret', otpauth_uri: 'otpauth://totp/SAFE?secret=totp-secret&issuer=SAFE' })
    vi.mocked(enableMfa).mockRejectedValue(new Error('C?digo incorrecto.'))
    renderSettings()
    fireEvent.change(await screen.findByLabelText('Confirma tu contrase\u00f1a actual'), {
      target: { value: 'CurrentPass123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Configurar 2FA' }))
    const code = await screen.findByLabelText('C\u00f3digo de autenticaci\u00f3n')
    const confirm = screen.getByRole('button', { name: 'Activar y volver a iniciar sesi\u00f3n' })
    fireEvent.change(code, { target: { value: '12345' } })
    expect(confirm).toBeDisabled()
    fireEvent.change(code, { target: { value: '123456' } })
    fireEvent.click(confirm)
    expect(await screen.findByRole('alert')).toHaveTextContent('C?digo incorrecto.')
    expect(screen.getByRole('img', { name: 'Código QR para configurar SAFE en la aplicación autenticadora' })).toBeInTheDocument()
    expect(confirm).toBeEnabled()
    fireEvent.click(screen.getByText('No puedo escanear el QR'))
    expect(screen.getByText('totp-secret')).toBeVisible()
    expect(mocks.logout).not.toHaveBeenCalled()
  })

  it('sin perfil muestra una nota en Notificaciones en lugar de un error', async () => {
    vi.mocked(getCollaboratorNotificationPreferences).mockRejectedValue(new ApiRequestError('El perfil de colaborador no está disponible para esta cuenta.', 'COLLABORATOR_PROFILE_UNAVAILABLE', 403))
    renderSettings()
    expect(await screen.findByRole('note')).toHaveTextContent('Podrás elegir tus avisos cuando SAFE apruebe tu postulación')
    expect(screen.queryByText('El perfil de colaborador no está disponible para esta cuenta.')).not.toBeInTheDocument()
  })
})
