import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCompanyFinancialIndicatorHistory,
  getCompanyFinancialIndicators,
  getMyFinancialRecords,
  type FinancialDraftRecord,
  type PersistedFinancialIndicator,
} from '@/api/public'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: 'company-1', nombre: 'MIPYME de prueba' },
    registrosFinancieros: {},
    isReadOnlyTour: false,
    companyContextLoading: false,
    companyContextUnavailable: false,
  }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMyFinancialRecords: vi.fn(),
  getCompanyFinancialIndicators: vi.fn(),
  getCompanyFinancialIndicatorHistory: vi.fn(),
}))

import { TodosIndicadoresScreen } from './TodosIndicadoresScreen'

const recordId = '00000000-0000-4000-8000-000000000001'

describe('TodosIndicadoresScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getMyFinancialRecords).mockResolvedValue([{
      id: recordId,
      empresa_id: 'company-1',
      periodo: '2026-10-01',
      version: 1,
      estado: 'VIGENTE',
      cluster: 'TRANSPORTE',
      utilidad_neta: '0',
      descuadre_balance: '0',
      balance_cuadrado: true,
      observaciones: null,
      valores: {},
      periodo_cerrado: true,
      sin_actividad: false,
      cierre_completo: true,
      calidad_datos: 'CIERRE_CONFIRMADO',
    } satisfies FinancialDraftRecord])
    vi.mocked(getCompanyFinancialIndicators).mockResolvedValue([{
      id: 'indicator-result-1',
      registro_financiero_id: recordId,
      codigo: 'SECTOR_CAJA',
      factor: 'LIQUIDEZ',
      nombre: 'Liquidez propia del sector',
      descripcion: 'Efectivo disponible frente a los gastos del negocio.',
      unidad: 'VECES',
      valor: '2.5',
      semaforo: 'VERDE',
      estado_calculo: 'CALCULADO',
      version_formula: '2.0',
      formula: 'EFECTIVO / GASTOS_OPERATIVOS',
      magnitudes: [],
      umbral_bueno: '2',
      umbral_regular: '1',
      mejor_si_mayor: true,
      metadata_snapshot_completa: true,
      fecha_corte: '2026-10-31',
    } satisfies PersistedFinancialIndicator])
    vi.mocked(getCompanyFinancialIndicatorHistory).mockResolvedValue([])
  })

  it('muestra los indicadores sectoriales calculados y guardados por el servidor', async () => {
    render(<MemoryRouter><TodosIndicadoresScreen /></MemoryRouter>)

    expect(await screen.findByText('Liquidez propia del sector')).toBeInTheDocument()
    expect(screen.getByText('2,50 veces')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Regla usada · v2.0'))
    expect(screen.getByText('Fórmula: Efectivo y equivalentes ÷ Gastos operativos')).toBeInTheDocument()
    expect(screen.getByText(/Corte: octubre de 2026/i)).toBeInTheDocument()
  })
})
