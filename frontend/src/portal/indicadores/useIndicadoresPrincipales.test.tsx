import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, getMainIndicators, saveMainIndicators } from '@/api/public'
import { DEFAULT_INDICADORES_PRINCIPALES, useIndicadoresPrincipales } from './useIndicadoresPrincipales'

const portal = vi.hoisted(() => ({ tour: false }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: portal.tour ? 'emp-1' : 'company-1' },
    isReadOnlyTour: portal.tour,
    companyContextLoading: false,
    companyContextUnavailable: false,
    indicadoresPrincipales: { 'emp-1': ['LIQ_02', 'SOL_02', 'REN_01', 'REN_02'] },
  }),
}))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMainIndicators: vi.fn(),
  saveMainIndicators: vi.fn(),
}))

describe('useIndicadoresPrincipales', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    portal.tour = false
  })

  it('usa la selección guardada en el servidor', async () => {
    vi.mocked(getMainIndicators).mockResolvedValue(['REN_04', 'LIQ_01', 'SOL_01', 'REN_08'])
    const { result } = renderHook(() => useIndicadoresPrincipales())
    await waitFor(() => expect(result.current.codigos).toEqual(['REN_04', 'LIQ_01', 'SOL_01', 'REN_08']))
    expect(getMainIndicators).toHaveBeenCalledWith('company-1')
  })

  it('sin selección guardada usa los cuatro por defecto', async () => {
    vi.mocked(getMainIndicators).mockResolvedValue([])
    const { result } = renderHook(() => useIndicadoresPrincipales())
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.codigos).toEqual(DEFAULT_INDICADORES_PRINCIPALES)
  })

  it('guarda en el servidor y actualiza la selección', async () => {
    vi.mocked(getMainIndicators).mockResolvedValue([])
    vi.mocked(saveMainIndicators).mockResolvedValue(['SOL_01', 'LIQ_01', 'REN_08', 'REN_04'])
    const { result } = renderHook(() => useIndicadoresPrincipales())
    await waitFor(() => expect(result.current.cargando).toBe(false))
    await act(() => result.current.guardar(['SOL_01', 'LIQ_01', 'REN_08', 'REN_04']))
    expect(saveMainIndicators).toHaveBeenCalledWith('company-1', ['SOL_01', 'LIQ_01', 'REN_08', 'REN_04'])
    expect(result.current.codigos).toEqual(['SOL_01', 'LIQ_01', 'REN_08', 'REN_04'])
  })

  it('un error de carga deja los por defecto y lo informa', async () => {
    vi.mocked(getMainIndicators).mockImplementation(() => Promise.reject(new ApiRequestError('Caído', 'X', 503)))
    const { result } = renderHook(() => useIndicadoresPrincipales())
    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.codigos).toEqual(DEFAULT_INDICADORES_PRINCIPALES)
  })

  it('en Tour usa la demostración y no consulta ni guarda', async () => {
    portal.tour = true
    const { result } = renderHook(() => useIndicadoresPrincipales())
    expect(result.current.codigos).toEqual(['LIQ_02', 'SOL_02', 'REN_01', 'REN_02'])
    expect(result.current.soloLectura).toBe(true)
    expect(getMainIndicators).not.toHaveBeenCalled()
  })
})
