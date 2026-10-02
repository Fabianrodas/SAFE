import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCollaboratorNotificationPreferences,
  updateCollaboratorNotificationPreference,
  type CollaboratorNotificationPreferences,
} from '@/api/public'
import { CollaboratorSettingsScreen } from './CollaboratorSettingsScreen'

const mocks = vi.hoisted(() => ({
  user: {
    userId: 'collaborator-a', role: 'COLABORADOR', nombres: 'Ana', apellidos: 'Paz',
    correo: 'ana@example.org', mfaHabilitado: false,
  },
  updateMode: vi.fn(),
}))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, toggleMfa: vi.fn() }) }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false }, actualizarPreferencia: mocks.updateMode }),
}))
vi.mock('@/api/public', () => ({
  getCollaboratorNotificationPreferences: vi.fn(),
  updateCollaboratorNotificationPreference: vi.fn(),
}))
vi.mock('./EliminarCuentaColaboradorModal', () => ({ EliminarCuentaColaboradorModal: () => null }))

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
    vi.mocked(getCollaboratorNotificationPreferences).mockResolvedValue(serverPreferences)
  })

  it('renders server values and persists a changed email preference', async () => {
    vi.mocked(updateCollaboratorNotificationPreference).mockResolvedValue({
      categoria: 'NEW_REQUEST', correo_activo: false, frecuencia: 'INMEDIATA',
    })
    renderSettings()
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
})
