import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: 'company-1', nombre: 'Acme' }, registrosFinancieros: [], simulaciones: {},
  }),
}))
vi.mock('@/api/public', () => ({
  getMyFinancialRecords: vi.fn().mockResolvedValue([]),
  getCompanyFinancialRecordComparison: vi.fn(),
  getCompanyFinancialIndicators: vi.fn(),
}))

import { CompararPeriodosScreen } from './CompararPeriodosScreen'
import { CompararIndicadoresScreen } from '@/portal/indicadores/CompararIndicadoresScreen'
import { TodosIndicadoresScreen } from '@/portal/indicadores/TodosIndicadoresScreen'
import { DetalleSimulacionScreen } from '@/portal/simulador/DetalleSimulacionScreen'

// PROD-17: toda pantalla del portal conserva su título, también sin datos.
describe('estados vacíos de comparación', () => {
  it('Comparar periodos mantiene su encabezado sin periodos suficientes', () => {
    render(<MemoryRouter><CompararPeriodosScreen /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Comparar periodos' })).toBeInTheDocument()
    expect(screen.getByText(/al menos 2 periodos/)).toBeInTheDocument()
  })

  it('Comparar indicadores mantiene su encabezado sin periodos suficientes', async () => {
    render(<MemoryRouter><CompararIndicadoresScreen /></MemoryRouter>)
    expect(await screen.findByRole('heading', { level: 1, name: 'Comparar indicadores' })).toBeInTheDocument()
    expect(screen.getByText(/al menos 2 periodos/)).toBeInTheDocument()
  })

  it('Todos los indicadores mantiene su encabezado sin periodos vigentes', async () => {
    render(<MemoryRouter><TodosIndicadoresScreen /></MemoryRouter>)
    expect(await screen.findByRole('heading', { level: 1, name: 'Todos los indicadores' })).toBeInTheDocument()
    expect(screen.getByText(/todavía no tiene periodos vigentes/)).toBeInTheDocument()
  })

  it('una simulación inexistente conserva un encabezado', () => {
    render(<MemoryRouter><DetalleSimulacionScreen /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Simulación' })).toBeInTheDocument()
    expect(screen.getByText('No se encontró esa simulación.')).toBeInTheDocument()
  })
})
