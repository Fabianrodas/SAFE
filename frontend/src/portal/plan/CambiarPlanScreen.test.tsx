import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { CambiarPlanScreen } from './CambiarPlanScreen'

vi.mock('./useMySubscription', () => ({
  useMySubscription: () => ({ billingMode: 'SIMULATED', subscription: null, loading: false, error: false }),
}))
vi.mock('./usePlanCatalog', () => ({ usePlanCatalog: () => ({ planes: [], loading: false, error: false }) }))
vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => ({ planActivoCodigo: 'CRECIMIENTO' }) }))

describe('CambiarPlanScreen', () => {
  it('no ofrece cambiar una compra simulada como si fuera una suscripción facturable', () => {
    render(<MemoryRouter><CambiarPlanScreen /></MemoryRouter>)

    expect(screen.getByText(/compra simulada/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /seleccionar/i })).not.toBeInTheDocument()
  })
})
