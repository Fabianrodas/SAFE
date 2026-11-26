import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCollaboratorNotifications } from '@/api/public'
import { Topbar } from './Topbar'

const auth = vi.hoisted(() => ({
  user: {
    userId: 'collaborator-a',
    role: 'COLABORADOR',
    nombres: 'Ana',
    apellidos: 'Paz',
    iniciales: 'AP',
  },
}))

vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: 'company-a' },
    obligacionesEmpresa: {},
    serverOwnedCompanyIds: new Set<string>(),
  }),
}))
vi.mock('@/portal/admin/components/AdminTopbar', () => ({ AdminTopbar: () => null }))
vi.mock('./AccountMenu', () => ({ AccountMenu: () => null }))
vi.mock('./CompanySwitcher', () => ({ CompanySwitcher: () => null }))
vi.mock('./IdentidadColaborador', () => ({ IdentidadColaborador: () => null }))
vi.mock('./MobileNavigationDrawer', () => ({ MobileMenuButton: () => null }))
vi.mock('@/api/public', () => ({
  getCollaboratorNotifications: vi.fn(),
  getNotifications: vi.fn(),
  markCollaboratorNotificationRead: vi.fn(),
  markNotificationRead: vi.fn(),
  processTaxReminders: vi.fn(),
}))

const existingNotice = {
  id: 'notice-a',
  tipo: 'NEW_REQUEST',
  titulo: 'Nueva solicitud',
  mensaje: 'Revisa tu bandeja.',
  prioridad: 'ALTA',
  leida: false,
  enlace_destino: '/app/solicitudes',
  created_at: '2026-10-02T12:00:00Z',
}
const arrivingNotice = {
  ...existingNotice,
  id: 'notice-b',
  tipo: 'NEW_REVIEW',
  titulo: 'Nueva reseña',
}

describe('collaborator topbar notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getCollaboratorNotifications).mockResolvedValue({ items: [existingNotice] })
  })

  it('refreshes the inbox when the notification panel opens', async () => {
    render(<MemoryRouter><Topbar onOpenMenu={vi.fn()} /></MemoryRouter>)
    await waitFor(() => expect(getCollaboratorNotifications).toHaveBeenCalledTimes(1))
    vi.mocked(getCollaboratorNotifications).mockResolvedValue({
      items: [existingNotice, arrivingNotice],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }))

    await waitFor(() => expect(getCollaboratorNotifications).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Nueva reseña')).toBeInTheDocument()
  })
})
