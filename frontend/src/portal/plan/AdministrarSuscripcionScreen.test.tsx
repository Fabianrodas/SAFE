import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AdministrarSuscripcionScreen } from './AdministrarSuscripcionScreen'

vi.mock('./useMySubscription', () => ({
  useMySubscription: () => ({ billingMode: 'SIMULATED', subscription: null, loading: false, error: false }),
}))

describe('AdministrarSuscripcionScreen', () => {
  it('aclara que el plan de onboarding no tiene renovación ni acciones de cobro', () => {
    render(<MemoryRouter><AdministrarSuscripcionScreen /></MemoryRouter>)

    expect(screen.getByText(/compra simulada/i)).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar suscripción' })).not.toBeInTheDocument()
  })
})
