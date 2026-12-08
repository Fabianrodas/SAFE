import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMarketplaceProfessionals } from '@/api/public'
import { MarketplaceScreen } from './MarketplaceScreen'

const portal = vi.hoisted(() => ({ tour: false }))

vi.mock('@/portal/PortalDataContext', async () => {
  const tour = await import('@/portal/tour/datos')
  return {
    usePortalData: () => ({ isReadOnlyTour: portal.tour, tourData: portal.tour ? tour : null }),
  }
})

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMarketplaceProfessionals: vi.fn(),
}))

describe('MarketplaceScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    portal.tour = false
    vi.mocked(getMarketplaceProfessionals).mockResolvedValue({
      items: [], featured: [], especialidades: [], total: 0, page: 1, page_size: 6, total_pages: 0,
    })
  })

  it('muestra profesionales referenciales en Tour sin pedir el catálogo real', () => {
    portal.tour = true
    render(<MemoryRouter><MarketplaceScreen /></MemoryRouter>)

    expect(screen.getByRole('heading', { name: 'María José Ramírez Alvear' })).toBeInTheDocument()
    expect(screen.getByText('Profesionales disponibles')).toBeInTheDocument()
    expect(screen.queryByRole('alert', { name: 'marketplace-load-error' })).not.toBeInTheDocument()
    expect(getMarketplaceProfessionals).not.toHaveBeenCalled()
  })
})
