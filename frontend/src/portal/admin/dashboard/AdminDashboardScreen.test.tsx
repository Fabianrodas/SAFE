import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import { getAdminApplications, getAdminDashboardMetrics, getAdminManagedCompanies } from '@/api/public'
import { AdminDashboardScreen } from './AdminDashboardScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))
vi.mock('@/api/public', () => ({
  getAdminDashboardMetrics: vi.fn(),
  getAdminManagedCompanies: vi.fn().mockResolvedValue({ items: [] }),
  getAdminApplications: vi.fn().mockResolvedValue({ items: [] }),
}))

const metrics = {
  totals: { active_users: 7, registered_companies: 4, active_subscriptions: 2, validated_professionals: 3 },
  monthly: Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(2025, 7 + index, 1))
    return {
      month: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
      registrations: index === 0 ? 5 : 0,
      subscriptions: index === 11 ? 2 : 0,
    }
  }),
}

// Los KpiTile animan sus números al entrar en pantalla; jsdom no trae IntersectionObserver.
class ObservadorFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return [] }
}
vi.stubGlobal('IntersectionObserver', ObservadorFalso)

function renderScreen() {
  return render(
    <MemoryRouter>
      <AdminDataProvider><AdminDashboardScreen /></AdminDataProvider>
    </MemoryRouter>,
  )
}

describe('AdminDashboardScreen aggregate metrics', () => {
  beforeEach(() => {
    vi.mocked(getAdminDashboardMetrics).mockReset()
    vi.mocked(getAdminManagedCompanies).mockResolvedValue({ items: [] } as never)
    vi.mocked(getAdminApplications).mockResolvedValue({ items: [] } as never)
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows a loading state, then renders backend totals and all localized monthly buckets', async () => {
    let resolveMetrics!: (value: typeof metrics) => void
    vi.mocked(getAdminDashboardMetrics).mockReturnValue(new Promise((resolve) => { resolveMetrics = resolve }))
    renderScreen()

    expect(screen.getByText(/cargando métricas/i)).toHaveAttribute('role', 'status')
    resolveMetrics(metrics)

    expect(await screen.findByText('7')).toBeVisible()
    expect(screen.getByText('4')).toBeVisible()
    expect(screen.getByText('2')).toBeVisible()
    expect(screen.getByText('3')).toBeVisible()
    expect(screen.queryByText('1,248')).not.toBeInTheDocument()
    expect(screen.queryByText('+12% vs. mes anterior')).not.toBeInTheDocument()
    expect(screen.getByText('ago 2025')).toBeVisible()
    expect(screen.getByText('jul 2026')).toBeVisible()
    expect(screen.getAllByLabelText('0 registros')).toHaveLength(11)
    expect(screen.getAllByLabelText('0 suscripciones')).toHaveLength(11)
  })

  it('renders zero totals and zero values for every month', async () => {
    vi.mocked(getAdminDashboardMetrics).mockResolvedValue({
      totals: { active_users: 0, registered_companies: 0, active_subscriptions: 0, validated_professionals: 0 },
      monthly: metrics.monthly.map((item) => ({ ...item, registrations: 0, subscriptions: 0 })),
    })
    renderScreen()

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.getAllByText('0')).toHaveLength(4)
    expect(screen.getAllByLabelText('0 registros')).toHaveLength(12)
    expect(screen.getAllByLabelText('0 suscripciones')).toHaveLength(12)
  })

  it('shows a recoverable error and retries the metrics request', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminDashboardMetrics)
      .mockRejectedValueOnce(new Error('fallo temporal'))
      .mockResolvedValueOnce(metrics)
    renderScreen()

    expect(await screen.findByText(/no se pudieron cargar las métricas/i)).toBeVisible()
    await user.click(screen.getByRole('button', { name: /reintentar/i }))
    expect(await screen.findByText('7')).toBeVisible()
    expect(getAdminDashboardMetrics).toHaveBeenCalledTimes(2)
  })
})
