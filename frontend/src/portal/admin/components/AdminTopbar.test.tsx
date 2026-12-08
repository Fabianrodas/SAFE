import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getNotifications, markNotificationRead, processTaxReminders } from '@/api/public'
import { AdminTopbar } from './AdminTopbar'

vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({ user: { userId: 'admin-a', role: 'ADMIN', nombres: 'Eva', apellidos: 'Paz', iniciales: 'EP', mfaHabilitado: true } }),
}))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ empresaActivaId: '', serverOwnedCompanyIds: new Set<string>(), setEmpresaActiva: vi.fn() }),
}))
vi.mock('@/portal/admin/security/AdminSecurityAlertsContext', () => ({
  useAdminSecurityAlerts: () => ({ alerts: [], error: null, isLoading: false, reload: vi.fn() }),
}))
vi.mock('@/portal/components/AccountMenu', () => ({ AccountMenu: () => null }))
vi.mock('@/portal/components/BotonTema', () => ({ BotonTema: () => null }))
vi.mock('@/portal/components/MobileNavigationDrawer', () => ({ MobileMenuButton: () => null }))
vi.mock('@/api/public', () => ({
  getCollaboratorNotifications: vi.fn(),
  getNotifications: vi.fn(),
  markCollaboratorNotificationRead: vi.fn(),
  markNotificationRead: vi.fn(),
  processTaxReminders: vi.fn(),
}))

const applicationNotice = {
  id: 'notice-a',
  empresa_id: null,
  tipo: 'NEW_APPLICATION',
  titulo: 'Nueva postulación profesional',
  mensaje: 'Ana Pérez postuló como Contadora.',
  prioridad: 'NORMAL',
  leida: false,
  enlace_destino: '/app/admin/usuarios?tab=applications&postulacion=app-1',
  created_at: '2026-12-07T12:00:00Z',
}

function Ubicacion() {
  const location = useLocation()
  return <p data-testid="ubicacion">{location.pathname + location.search}</p>
}

describe('AdminTopbar notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getNotifications).mockResolvedValue({ items: [applicationNotice], next_cursor: null, unread_count: 1 })
    vi.mocked(markNotificationRead).mockResolvedValue({ id: 'notice-a', leida: true, read_at: '2026-12-07T12:01:00Z' })
  })

  it('muestra los avisos de postulaciones y abre el expediente desde la campana', async () => {
    render(
      <MemoryRouter initialEntries={['/app/dashboard']}>
        <Ubicacion />
        <Routes><Route path="*" element={<AdminTopbar onOpenMenu={vi.fn()} />} /></Routes>
      </MemoryRouter>,
    )
    const bell = screen.getByRole('button', { name: 'Notificaciones' })
    await waitFor(() => expect(bell).toHaveTextContent('1'))
    expect(processTaxReminders).not.toHaveBeenCalled()

    fireEvent.click(bell)
    fireEvent.click(await screen.findByText('Nueva postulación profesional'))

    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/admin/usuarios?tab=applications&postulacion=app-1'))
    expect(markNotificationRead).toHaveBeenCalledWith('notice-a')
  })
})
