import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/api/client'
import { getFinancialUsage } from '@/api/finance'
import { getCompanySimulations } from '@/api/simulations'
import { useUsoDelPlan } from './useUsoDelPlan'

vi.mock('@/api/finance', () => ({ getFinancialUsage: vi.fn() }))
vi.mock('@/api/simulations', () => ({ getCompanySimulations: vi.fn() }))

describe('useUsoDelPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('cuenta periodos y simulaciones reales de la empresa', async () => {
    vi.mocked(getFinancialUsage).mockResolvedValue({ registros: 103, vigentes: 102 })
    vi.mocked(getCompanySimulations).mockResolvedValue({
      items: [],
      total: 7,
      page: 1,
      page_size: 1,
    })
    const { result } = renderHook(() => useUsoDelPlan('company-1', true))
    await waitFor(() => expect(result.current).toMatchObject({ estado: 'listo', datos: { registros: 103, vigentes: 102, simulaciones: 7 } }))
    expect(getFinancialUsage).toHaveBeenCalledWith('company-1')
    expect(getCompanySimulations).toHaveBeenCalledWith('company-1', 1, 1)
  })

  it('un plan sin simulador conserva el resto de las estadísticas', async () => {
    vi.mocked(getFinancialUsage).mockResolvedValue({ registros: 1, vigentes: 1 })
    vi.mocked(getCompanySimulations).mockImplementation(
      () => Promise.reject(new ApiRequestError('Sin módulo', 'SIMULATION_MODULE_FORBIDDEN', 403)),
    )
    const { result } = renderHook(() => useUsoDelPlan('company-1', true))
    await waitFor(() => expect(result.current).toMatchObject({ estado: 'listo', datos: { registros: 1, vigentes: 1, simulaciones: null } }))
  })

  it('muestra un fallo de consulta y permite reintentar sin convertirlo en cero', async () => {
    vi.mocked(getFinancialUsage)
      .mockRejectedValueOnce(new ApiRequestError('No disponible', 'DATABASE_UNAVAILABLE', 503))
      .mockResolvedValueOnce({ registros: 1, vigentes: 1 })
    vi.mocked(getCompanySimulations).mockResolvedValue({ items: [], total: 7, page: 1, page_size: 1 })

    const { result } = renderHook(() => useUsoDelPlan('company-1', true))
    await waitFor(() => expect(result.current).toMatchObject({ estado: 'error' }))
    act(() => result.current.reintentar())
    await waitFor(() => expect(result.current).toMatchObject({
      estado: 'listo', datos: { registros: 1, vigentes: 1, simulaciones: 7 },
    }))
  })

  it('no consulta la API cuando está deshabilitado (Tour)', () => {
    const { result } = renderHook(() => useUsoDelPlan('emp-1', false))
    expect(result.current.estado).toBe('inactivo')
    expect(getFinancialUsage).not.toHaveBeenCalled()
  })
})
