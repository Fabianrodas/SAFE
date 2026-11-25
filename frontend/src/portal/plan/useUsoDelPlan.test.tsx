import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, getCompanySimulations, getMyFinancialRecords } from '@/api/public'
import { useUsoDelPlan } from './useUsoDelPlan'

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMyFinancialRecords: vi.fn(),
  getCompanySimulations: vi.fn(),
}))

const registro = (estado: string) => ({ id: estado, periodo: '2026-09-01', version: 1, estado, observaciones: null, valores: {} })

// Antes las estadísticas de uso contaban datos de ejemplo del contexto local.
describe('useUsoDelPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('cuenta periodos y simulaciones reales de la empresa', async () => {
    vi.mocked(getMyFinancialRecords).mockResolvedValue([registro('VIGENTE'), registro('BORRADOR'), registro('VIGENTE')] as never)
    const esteMes = new Date().toISOString()
    vi.mocked(getCompanySimulations).mockResolvedValue({
      items: [{ created_at: esteMes }, { created_at: '2020-01-05T10:00:00Z' }] as never,
      total: 7,
      page: 1,
      page_size: 50,
    })
    const { result } = renderHook(() => useUsoDelPlan('company-1', true))
    await waitFor(() => expect(result.current).toEqual({ registros: 3, vigentes: 2, simulaciones: 7, simulacionesMes: 1 }))
    expect(getCompanySimulations).toHaveBeenCalledWith('company-1', 1, 50)
  })

  it('un plan sin simulador cuenta cero simulaciones sin romper el resto', async () => {
    vi.mocked(getMyFinancialRecords).mockResolvedValue([registro('VIGENTE')] as never)
    vi.mocked(getCompanySimulations).mockImplementation(
      () => Promise.reject(new ApiRequestError('Sin módulo', 'SIMULATION_MODULE_FORBIDDEN', 403)),
    )
    const { result } = renderHook(() => useUsoDelPlan('company-1', true))
    await waitFor(() => expect(result.current).toEqual({ registros: 1, vigentes: 1, simulaciones: 0, simulacionesMes: 0 }))
  })

  it('no consulta la API cuando está deshabilitado (Tour)', () => {
    const { result } = renderHook(() => useUsoDelPlan('emp-1', false))
    expect(result.current).toBeNull()
    expect(getMyFinancialRecords).not.toHaveBeenCalled()
  })
})
