import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiRequestError, type AdminSecurityAlertsResponse } from '@/api/public'
import { AdminSecurityAlertsProvider } from '@/portal/admin/security/AdminSecurityAlertsContext'
import { AdminSecurityAlertsScreen } from './AdminSecurityAlertsScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

const api = vi.hoisted(() => ({ alerts: vi.fn() }))

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return { ...actual, getAdminSecurityAlerts: api.alerts }
})

const response: AdminSecurityAlertsResponse = {
  ventana_minutos: 10,
  umbral_intentos: 3,
  items: [{
    id: 'log-threshold-3',
    tipo: 'AUTENTICACION',
    titulo: 'Intentos de acceso consecutivos',
    descripcion: 'Tres intentos fallidos desde una misma IP.',
    gravedad: 'MEDIA',
    estado: 'ABIERTA',
    cuenta: 'No identificada',
    direccion_ip: '203.0.113.20',
    ubicacion: 'No disponible',
    created_at: '2026-10-02T12:00:00Z',
    last_seen_at: '2026-10-02T12:03:00Z',
    intentos: 3,
  }],
}

function renderScreen() {
  return render(<MemoryRouter><AdminSecurityAlertsProvider><AdminSecurityAlertsScreen /></AdminSecurityAlertsProvider></MemoryRouter>)
}

describe('AdminSecurityAlertsScreen', () => {
  beforeEach(() => api.alerts.mockReset().mockResolvedValue(response))

  it('shows only server-derived active alerts and keeps them read-only', async () => {
    const user = userEvent.setup()
    renderScreen()

    expect(await screen.findByText('Intentos de acceso consecutivos')).toBeVisible()
    expect(screen.getByText('203.0.113.20')).toBeVisible()
    expect(screen.queryByText('maria@industriasnorte.ec')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver alerta Intentos de acceso consecutivos' }))
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByText('No identificada')).toBeVisible()
    expect(within(drawer).getByText('No disponible')).toBeVisible()
    expect(within(drawer).queryByRole('button', { name: /resolver/i })).not.toBeInTheDocument()
  })

  it('shows an empty state when no attempts qualify', async () => {
    api.alerts.mockResolvedValueOnce({ ...response, items: [] })
    renderScreen()

    expect(await screen.findByText('No hay alertas activas')).toBeVisible()
    expect(screen.getByText(/No se registraron tres intentos fallidos consecutivos/)).toBeVisible()
  })

  it('offers retry after a failed request and never reuses seed alerts', async () => {
    const user = userEvent.setup()
    api.alerts.mockRejectedValueOnce(new ApiRequestError('Alertas no disponibles.', 'SERVICE_UNAVAILABLE', 503))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent('Alertas no disponibles.')
    expect(screen.queryByText('Intentos fallidos consecutivos')).not.toBeInTheDocument()
    api.alerts.mockResolvedValueOnce(response)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Intentos de acceso consecutivos')).toBeVisible()
  })

  it('refreshes periodically on demand, shows the query time, and keeps the last result marked stale on error', async () => {
    const user = userEvent.setup()
    api.alerts.mockResolvedValue(response)
    renderScreen()

    expect(await screen.findByText('Intentos de acceso consecutivos')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('Actualizado:')
    api.alerts.mockRejectedValueOnce(new ApiRequestError('No se pudo actualizar.', 'SERVICE_UNAVAILABLE', 503))
    await user.click(screen.getByRole('button', { name: 'Actualizar alertas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo actualizar.')
    expect(screen.getByText('Intentos de acceso consecutivos')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('Última consulta:')
    expect(api.alerts).toHaveBeenCalledTimes(2)
  })
})
