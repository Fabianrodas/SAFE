import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMainIndicators, saveMainIndicators } from '@/api/public'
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
  saveMainIndicators: vi.fn(),
}))

describe('IndicadoresPrincipalesScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getMainIndicators).mockResolvedValue(['REN_04', 'LIQ_01', 'SOL_01', 'REN_08'])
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
})
