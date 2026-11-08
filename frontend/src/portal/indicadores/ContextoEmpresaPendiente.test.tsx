import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  getCompanyFinancialIndicators,
  getCompanyFinancialRecordComparison,
  getMyFinancialRecords,
} from '@/api/public'

// Mientras se restaura la empresa real, el contexto aún contiene la empresa de
// demostración `emp-1` y sus registros semilla: no deben consultarse en la API.
vi.mock('@/portal/PortalDataContext', async () => {
  const semilla = await import('@/portal/data/semilla-portal')
  return {
    usePortalData: () => ({
      empresaActiva: { id: 'emp-1', nombre: 'Textiles Andina' },
      registrosFinancieros: semilla.registrosFinancierosSemilla,
      indicadoresPrincipales: {},
      companyContextLoading: true,
      companyContextUnavailable: false,
    }),
  }
})
vi.mock('@/api/public', () => ({
  getMyFinancialRecords: vi.fn().mockResolvedValue([]),
  getCompanyFinancialIndicators: vi.fn().mockResolvedValue(null),
  getCompanyFinancialRecordComparison: vi.fn().mockResolvedValue(null),
}))

import { CompararIndicadoresScreen } from './CompararIndicadoresScreen'
import { TodosIndicadoresScreen } from './TodosIndicadoresScreen'

describe('pantallas de indicadores con contexto de empresa pendiente', () => {
  it.each([
    ['Comparar indicadores', CompararIndicadoresScreen],
    ['Todos los indicadores', TodosIndicadoresScreen],
  ])('%s no consulta la API con la empresa de demostración', async (_name, Screen) => {
    render(<MemoryRouter><Screen /></MemoryRouter>)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(getMyFinancialRecords).not.toHaveBeenCalled()
    expect(getCompanyFinancialIndicators).not.toHaveBeenCalled()
    expect(getCompanyFinancialRecordComparison).not.toHaveBeenCalled()
  })
})
