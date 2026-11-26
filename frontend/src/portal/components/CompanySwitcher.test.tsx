import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresas: [],
    empresaActiva: null,
    setEmpresaActiva: vi.fn(),
    isReadOnlyTour: true,
    companyContextLoading: false,
    companyContextUnavailable: false,
  }),
}))

import { CompanySwitcher } from './CompanySwitcher'

describe('CompanySwitcher en modo Tour', () => {
  it('usa una etiqueta legible en modo oscuro', () => {
    render(<MemoryRouter><CompanySwitcher /></MemoryRouter>)

    const etiqueta = screen.getByText('Modo Tour · Referencial')
    expect(etiqueta).toHaveClass('dark:bg-card')
    expect(etiqueta).toHaveClass('dark:text-ink-900')
  })
})
