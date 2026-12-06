import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanesPage } from './PlanesPage'

const { usePlanCatalog } = vi.hoisted(() => ({ usePlanCatalog: vi.fn() }))
vi.mock('@/portal/plan/usePlanCatalog', () => ({ usePlanCatalog }))

const planes = [
  { codigo: 'ESENCIAL', nombre: 'Plan Esencial', precio: 29, destacado: false, empresas: '1 empresa', simulaciones: '5 simulaciones', soporte: 'General', beneficios: [], moduleCodes: [], limiteEmpresas: 1, limits: {} },
  { codigo: 'CRECIMIENTO', nombre: 'Plan Crecimiento', precio: 59, destacado: true, empresas: '3 empresas', simulaciones: '20 simulaciones', soporte: 'Prioritario', beneficios: [], moduleCodes: [], limiteEmpresas: 3, limits: {} },
  { codigo: 'CORPORATIVO', nombre: 'Plan Corporativo', precio: 119, destacado: false, empresas: '10 empresas', simulaciones: 'Ilimitadas', soporte: 'Dedicado', beneficios: [], moduleCodes: [], limiteEmpresas: 10, limits: {} },
]

describe('PlanesPage', () => {
  beforeEach(() => usePlanCatalog.mockReturnValue({ planes, loading: false, error: false }))

  it('envía el código de la tarjeta elegida al flujo de contratación', () => {
    const onContratarPlan = vi.fn()
    render(<MemoryRouter><PlanesPage onContratarPlan={onContratarPlan} /></MemoryRouter>)

    fireEvent.click(screen.getByRole('button', { name: 'Contratar Plan Crecimiento' }))

    expect(onContratarPlan).toHaveBeenCalledWith('CRECIMIENTO')
  })
})
