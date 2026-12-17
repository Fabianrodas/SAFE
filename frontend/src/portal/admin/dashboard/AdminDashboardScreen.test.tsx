import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import { getAdminApplications, getAdminDashboardMetrics, getAdminManagedCompanies } from '@/api/public'
import { AdminDashboardScreen } from './AdminDashboardScreen'
import { acumular, lecturaResumen, mesesVisibles } from './resumen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))
vi.mock('@/api/public', () => ({
  getAdminDashboardMetrics: vi.fn(),
  getAdminManagedCompanies: vi.fn().mockResolvedValue({ items: [] }),
  getAdminApplications: vi.fn().mockResolvedValue({ items: [] }),
  getAdminDeletionRequests: vi.fn().mockResolvedValue({ items: [], total: 1 }),
  getAdminOperationsAudit: vi.fn().mockResolvedValue({ incidents: [{ estado: 'ABIERTA' }, { estado: 'RESUELTA' }], logs: [], audits: [] }),
}))
vi.mock('@/portal/admin/security/AdminSecurityAlertsContext', () => ({
  useAdminSecurityAlerts: () => ({ alerts: [], error: null, isLoading: false, reload: vi.fn() }),
}))

const comparisons = (['MES', 'YTD', 'MAT'] as const).map((vista) => ({
  vista, desde: '2026-07-01', hasta: '2026-07-15', anterior_desde: '2025-07-01', anterior_hasta: '2025-07-15',
  registrations: 3, registrations_previous: vista === 'MAT' ? null : 1, paid_subscriptions: 2, paid_subscriptions_previous: vista === 'MAT' ? null : 2,
}))
const metrics = {
  comparisons,
  totals: { active_users: 7, registered_companies: 4, active_subscriptions: 2, trial_subscriptions: 1, simulated_subscriptions: 1, validated_professionals: 3 },
  monthly: Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(2025, 7 + index, 1))
    return {
      month: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
      registrations: index === 0 ? 5 : 0,
      eligible_company_registrations: index === 0 ? 5 : 0,
      paid_conversions: index === 0 ? 2 : 0,
      paid_subscriptions: index === 11 ? 2 : 0,
      trial_subscriptions: 0,
      simulated_subscriptions: 0,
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
    vi.mocked(getAdminApplications).mockResolvedValue({ items: [], total: 0 } as never)
  })
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

  it('shows a loading state, then renders backend totals and all localized monthly buckets', async () => {
    let resolveMetrics!: (value: typeof metrics) => void
    vi.mocked(getAdminDashboardMetrics).mockReturnValue(new Promise((resolve) => { resolveMetrics = resolve }))
    renderScreen()

    expect(screen.getByText(/cargando métricas/i)).toHaveAttribute('role', 'status')
    resolveMetrics(metrics)

    expect(await screen.findByText('7')).toBeVisible()
    const tarjeta = (titulo: string) => screen.getByRole('heading', { name: titulo }).closest('a, article')
    expect(tarjeta('Empresas registradas')).toHaveTextContent('Empresas registradas4')
    expect(tarjeta('Suscripciones pagadas vigentes')).toHaveTextContent('Suscripciones pagadas vigentes2')
    expect(screen.getByText(/pagos confirmados en los primeros 30 días/i)).toHaveTextContent('2 pagadas, 0 pruebas y 0 simuladas')
    expect(tarjeta('Profesionales validados')).toHaveTextContent('Profesionales validados3')
    expect(screen.queryByText('1,248')).not.toBeInTheDocument()
    expect(screen.queryByText('+12% vs. mes anterior')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Crecimiento de la plataforma' })).toBeVisible()
    expect(screen.getByRole('radio', { name: '12 meses' })).toHaveAttribute('aria-checked', 'true')
  })

  it('compara con las mismas fechas del año anterior y no inventa cambios sin historial', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminDashboardMetrics).mockResolvedValue(metrics)
    renderScreen()

    expect(await screen.findByText('1–15 jul 2026 frente a 1–15 jul 2025.')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Usuarios activos' }).closest('a')).toHaveTextContent('+2 vs. 1–15 jul 2025')
    await user.click(screen.getByRole('radio', { name: 'MAT' }))
    expect(screen.getByText(/SAFE aún no operaba en todo el periodo/)).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Usuarios activos' }).closest('a')).not.toHaveTextContent('vs.')
  })

  it('renders zero totals and zero values for every month', async () => {
    vi.mocked(getAdminDashboardMetrics).mockResolvedValue({
      comparisons: comparisons.map((item) => ({ ...item, registrations: 0, registrations_previous: 0, paid_subscriptions: 0, paid_subscriptions_previous: 0 })),
      totals: { active_users: 0, registered_companies: 0, active_subscriptions: 0, trial_subscriptions: 0, simulated_subscriptions: 0, validated_professionals: 0 },
      monthly: metrics.monthly.map((item) => ({ ...item, registrations: 0, eligible_company_registrations: 0, paid_conversions: 0, paid_subscriptions: 0, trial_subscriptions: 0, simulated_subscriptions: 0 })),
    })
    renderScreen()

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Usuarios activos' }).closest('a')).toHaveTextContent('Usuarios activos0')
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

describe('Pendientes de revisar', () => {
  it('cuenta lo que espera una decisión y enlaza a cada lista', async () => {
    vi.mocked(getAdminDashboardMetrics).mockResolvedValue(metrics)
    vi.mocked(getAdminManagedCompanies).mockResolvedValue({ items: [] } as never)
    vi.mocked(getAdminApplications).mockResolvedValue({ items: [], total: 2 } as never)
    renderScreen()

    expect(await screen.findByLabelText('4 pendientes')).toBeVisible()
    expect(screen.getByRole('link', { name: /Postulaciones por revisar/ })).toHaveAttribute('href', '/app/admin/usuarios?tab=applications')
    expect(screen.getByRole('link', { name: /Incidencias abiertas/ })).toHaveTextContent('1')
  })
})

describe('lecturas del resumen', () => {
  it('acumula y resume el periodo', () => {
    expect(acumular([1, 0, 3])).toEqual([1, 1, 4])
    const meses = [
      { month: '2026-09', registrations: 0, eligible_company_registrations: 0, paid_conversions: 0, paid_subscriptions: 0, trial_subscriptions: 0, simulated_subscriptions: 0 },
      { month: '2026-10', registrations: 1, eligible_company_registrations: 1, paid_conversions: 0, paid_subscriptions: 0, trial_subscriptions: 0, simulated_subscriptions: 0 },
      { month: '2026-11', registrations: 4, eligible_company_registrations: 4, paid_conversions: 2, paid_subscriptions: 2, trial_subscriptions: 1, simulated_subscriptions: 1 },
    ]
    expect(lecturaResumen(meses)).toMatchObject({ conversion: 0.4, mejorMes: meses[2] })
    expect(lecturaResumen([meses[0]]).conversion).toBeNull()
  })
})

describe('mesesVisibles', () => {
  it('quita los meses vacíos del inicio y deja al menos dos', () => {
    const mes = (month: string, registrations = 0) => ({ month, registrations, eligible_company_registrations: 0, paid_conversions: 0, paid_subscriptions: 0, trial_subscriptions: 0, simulated_subscriptions: 0 })
    const datos = [mes('2026-01'), mes('2026-02'), mes('2026-03', 4), mes('2026-04')]
    // Un mes en cero antes del primer movimiento, para que la curva acumulada arranque en cero.
    expect(mesesVisibles(datos, 12).map((m) => m.month)).toEqual(['2026-02', '2026-03', '2026-04'])
    expect(mesesVisibles(datos, 3).map((m) => m.month)).toEqual(['2026-02', '2026-03', '2026-04'])
    expect(mesesVisibles(datos.map((m) => ({ ...m, registrations: 0 })), 12)).toHaveLength(2)
    expect(mesesVisibles([mes('2026-01', 1), mes('2026-02')], 12)).toHaveLength(2)
  })
})
