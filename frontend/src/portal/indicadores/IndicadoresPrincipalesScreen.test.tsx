import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCompanyFinancialIndicatorCatalog,
  getMainIndicators,
  saveMainIndicators,
} from '@/api/public'
import { IndicadoresPrincipalesScreen } from './IndicadoresPrincipalesScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: 'company-1' },
    isReadOnlyTour: false,
    companyContextLoading: false,
    companyContextUnavailable: false,
    indicadoresPrincipales: {},
  }),
}))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMainIndicators: vi.fn(),
  getCompanyFinancialIndicatorCatalog: vi.fn(),
  saveMainIndicators: vi.fn(),
}))

describe('IndicadoresPrincipalesScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getMainIndicators).mockResolvedValue(['REN_04', 'LIQ_01', 'SOL_01', 'REN_08'])
    vi.mocked(getCompanyFinancialIndicatorCatalog).mockResolvedValue({
      indicadores: [{
        codigo: 'SECTOR_CAJA',
        factor: 'LIQUIDEZ',
        nombre: 'Caja propia del sector',
        descripcion: 'Evalúa el efectivo disponible.',
        formula: 'EFECTIVO / 10',
        unidad: 'VECES',
        version_formula: '1.0',
        umbral_bueno: '10',
        umbral_regular: '5',
        mejor_si_mayor: true,
        es_principal: true,
      }],
    })
  })

  it('muestra la selección guardada y persiste un cambio en el servidor', async () => {
    vi.mocked(saveMainIndicators).mockImplementation(async (_id, codigos) => codigos)
    render(<MemoryRouter><IndicadoresPrincipalesScreen /></MemoryRouter>)
    await waitFor(() => expect(getMainIndicators).toHaveBeenCalledWith('company-1'))
    const quitar = await screen.findAllByRole('button', { name: 'Quitar indicador' })
    fireEvent.click(quitar[0])
    const agregar = screen.getAllByRole('button', { name: 'Agregar' })
    fireEvent.click(agregar[0])
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(saveMainIndicators).toHaveBeenCalledTimes(1))
    const [, enviados] = vi.mocked(saveMainIndicators).mock.calls[0]
    expect(enviados).toHaveLength(4)
    expect(enviados).not.toContain('REN_04')
    expect(await screen.findByText('Guardado.')).toBeInTheDocument()
  })

  it('exige cuatro y muestra el error del servidor', async () => {
    vi.mocked(saveMainIndicators).mockRejectedValueOnce(new Error('No pudimos guardar.'))
    render(<MemoryRouter><IndicadoresPrincipalesScreen /></MemoryRouter>)
    const quitar = await screen.findAllByRole('button', { name: 'Quitar indicador' })
    fireEvent.click(quitar[0])
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Elige exactamente cuatro indicadores.')).toBeInTheDocument()
    expect(saveMainIndicators).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Agregar' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('No pudimos guardar.')).toBeInTheDocument()
  })

  it('mantiene utilizable una selección histórica cuyo indicador ya no está publicado', async () => {
    vi.mocked(getMainIndicators).mockResolvedValue([
      'INDICADOR_RETIRADO', 'LIQ_01', 'SOL_01', 'REN_08',
    ])
    vi.mocked(getCompanyFinancialIndicatorCatalog).mockResolvedValueOnce({
      indicadores: [
        { codigo: 'LIQ_01', factor: 'LIQUIDEZ', nombre: 'Liquidez corriente', descripcion: null, formula: 'ACTIVO_CORRIENTE / PASIVO_CORRIENTE', unidad: 'RATIO', version_formula: '1.0', umbral_bueno: '1.5', umbral_regular: '1.0', mejor_si_mayor: true, es_principal: true },
        { codigo: 'SOL_01', factor: 'SOLVENCIA', nombre: 'Endeudamiento del activo', descripcion: null, formula: 'PASIVO_TOTAL / ACTIVO_TOTAL', unidad: 'PORCENTAJE', version_formula: '1.0', umbral_bueno: '0.4', umbral_regular: '0.6', mejor_si_mayor: false, es_principal: true },
        { codigo: 'REN_08', factor: 'RENTABILIDAD', nombre: 'ROE', descripcion: null, formula: 'UTILIDAD_NETA / PATRIMONIO', unidad: 'PORCENTAJE', version_formula: '1.0', umbral_bueno: '0.15', umbral_regular: '0.06', mejor_si_mayor: true, es_principal: true },
      ],
    })
    render(<MemoryRouter><IndicadoresPrincipalesScreen /></MemoryRouter>)

    expect(await screen.findByText('Indicador no disponible')).toBeInTheDocument()
    expect(screen.getByText(/INDICADOR_RETIRADO/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Quitar indicador' })).toHaveLength(4)
  })

  it('permite escoger indicadores publicados para el sector aunque no existan en el catálogo local', async () => {
    vi.mocked(saveMainIndicators).mockImplementation(async (_id, codigos) => codigos)
    render(<MemoryRouter><IndicadoresPrincipalesScreen /></MemoryRouter>)

    expect(await screen.findByText('Caja propia del sector')).toBeInTheDocument()
    fireEvent.click((await screen.findAllByRole('button', { name: 'Quitar indicador' }))[0])
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(saveMainIndicators).toHaveBeenCalledWith(
      'company-1', expect.arrayContaining(['SECTOR_CAJA']),
    ))
  })
})
