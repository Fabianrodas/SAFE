import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { getAdminApplications, getAdminManagedCompanies } from '@/api/public'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import { AdminRecentActivity } from './AdminRecentActivity'

vi.mock('@/api/public', () => ({
  getAdminApplications: vi.fn(),
  getAdminManagedCompanies: vi.fn(),
}))

const companyPage = {
  items: [{
    id: 'company-api-1', nombre_comercial: 'Empresa desde API', ciudad: 'Quito',
    plan: 'Plan API', subscription_state: 'ACTIVA', created_at: '2026-10-20T12:00:00Z',
  }],
  page: 1, page_size: 4, total: 1, total_pages: 1,
}

const applicationsPage = {
  items: [{
    id: 'application-api-1', nombres: 'Persona API', apellidos: 'Reciente',
    area_especializacion: 'Impuestos', estado: 'PENDIENTE',
    created_at: '2026-10-21T12:00:00Z', reviewed_at: null,
    tiene_cv: true, tiene_credencial: false,
  }],
  page: 1, page_size: 4, total: 1, total_pages: 1,
}

function renderActivity() {
  return render(
    <MemoryRouter>
      <AdminDataProvider><AdminRecentActivity /></AdminDataProvider>
    </MemoryRouter>,
  )
}

describe('AdminRecentActivity API lists', () => {
  beforeEach(() => {
    vi.mocked(getAdminManagedCompanies).mockReset()
    vi.mocked(getAdminApplications).mockReset()
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows accessible loading states and requests four latest records', () => {
    vi.mocked(getAdminManagedCompanies).mockReturnValue(new Promise(() => {}))
    vi.mocked(getAdminApplications).mockReturnValue(new Promise(() => {}))
    renderActivity()

    expect(screen.getByRole('status', { name: /empresas recientes/i })).toBeVisible()
    expect(screen.getByRole('status', { name: /solicitudes recientes/i })).toBeVisible()
    expect(getAdminManagedCompanies).toHaveBeenCalledWith({ page: 1, pageSize: 4 })
    expect(getAdminApplications).toHaveBeenCalledWith({ page: 1, pageSize: 4, order: 'recientes' })
  })

  it('renders backend rows and never exposes seeded company or application rows', async () => {
    vi.mocked(getAdminManagedCompanies).mockResolvedValue(companyPage as never)
    vi.mocked(getAdminApplications).mockResolvedValue(applicationsPage as never)
    renderActivity()

    expect(await screen.findByText('Empresa desde API')).toBeVisible()
    expect(screen.getByText('Persona API Reciente')).toBeVisible()
    expect(screen.queryByText('Construyendo Futuro')).not.toBeInTheDocument()
    expect(screen.queryByText(/Emilio/)).not.toBeInTheDocument()
  })

  it('shows an empty message when both APIs return no records', async () => {
    vi.mocked(getAdminManagedCompanies).mockResolvedValue({ ...companyPage, items: [], total: 0 } as never)
    vi.mocked(getAdminApplications).mockResolvedValue({ ...applicationsPage, items: [], total: 0 } as never)
    renderActivity()

    expect(await screen.findByText('No hay empresas recientes.')).toBeVisible()
    expect(screen.getByText('No hay solicitudes recientes.')).toBeVisible()
  })

  it('keeps successful rows visible and retries only the failed card', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminManagedCompanies)
      .mockRejectedValueOnce(new Error('fallo temporal'))
      .mockResolvedValueOnce(companyPage as never)
    vi.mocked(getAdminApplications).mockResolvedValue(applicationsPage as never)
    renderActivity()

    const companyCard = screen.getByRole('region', { name: 'Empresas recientes' })
    const applicationCard = screen.getByRole('region', { name: 'Solicitudes recientes' })
    expect(await within(companyCard).findByRole('alert')).toHaveTextContent(/no se pudieron cargar/i)
    expect(within(applicationCard).getByText('Persona API Reciente')).toBeVisible()
    expect(within(companyCard).queryByText('Construyendo Futuro')).not.toBeInTheDocument()

    await user.click(within(companyCard).getByRole('button', { name: 'Reintentar' }))
    expect(await within(companyCard).findByText('Empresa desde API')).toBeVisible()
    expect(getAdminManagedCompanies).toHaveBeenCalledTimes(2)
    expect(getAdminApplications).toHaveBeenCalledTimes(1)
  })
})
