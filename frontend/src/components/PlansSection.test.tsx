import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlansSection } from './PlansSection'

const { usePlanCatalog } = vi.hoisted(() => ({ usePlanCatalog: vi.fn() }))
vi.mock('@/portal/plan/usePlanCatalog', () => ({ usePlanCatalog }))

describe('PlansSection', () => {
  beforeEach(() => usePlanCatalog.mockReturnValue({
    planes: [{ codigo: 'ESENCIAL', nombre: 'Plan Esencial', precio: 29, destacado: false, empresas: '1 empresa', simulaciones: '5 simulaciones', soporte: 'General', beneficios: [], moduleCodes: [], limiteEmpresas: 1, limits: {} }],
    loading: false,
    error: false,
  }))

  it('conecta el botón de cada plan con su contratación', () => {
    const onContratarPlan = vi.fn()
    render(<MemoryRouter><PlansSection onContratarPlan={onContratarPlan} /></MemoryRouter>)

    fireEvent.click(screen.getByRole('button', { name: 'Contratar' }))

    expect(onContratarPlan).toHaveBeenCalledWith('ESENCIAL')
  })
})
