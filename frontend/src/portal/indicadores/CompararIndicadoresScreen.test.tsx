import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCompanyFinancialPeriodView,
  getCompanyFinancialRecordComparison,
  getMyFinancialRecords,
  type FinancialDraftRecord,
} from '@/api/public'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: 'company-1', nombre: 'MIPYME de prueba' },
    registrosFinancieros: {},
    companyContextLoading: false,
    companyContextUnavailable: false,
  }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMyFinancialRecords: vi.fn(),
  getCompanyFinancialRecordComparison: vi.fn(),
  getCompanyFinancialPeriodView: vi.fn(),
}))

import { CompararIndicadoresScreen } from './CompararIndicadoresScreen'

const record = (id: string, periodo: string): FinancialDraftRecord => ({
  id,
  empresa_id: 'company-1',
  periodo,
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
})

describe('CompararIndicadoresScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(getMyFinancialRecords).mockResolvedValue([
      record('00000000-0000-4000-8000-000000000001', '2026-07-01'),
      record('00000000-0000-4000-8000-000000000002', '2026-10-01'),
    ])
    vi.mocked(getCompanyFinancialRecordComparison).mockResolvedValue({
      periodo_a: { id: 'record-a', periodo: '2026-07-01', version: 1 },
      periodo_b: { id: 'record-b', periodo: '2026-10-01', version: 1 },
      indicadores: [{
        codigo: 'SECTOR_CAJA',
        factor: 'LIQUIDEZ',
        nombre: 'Liquidez del sector',
        unidad: 'PORCENTAJE',
        mejor_si_mayor: true,
        a: {
          valor: '3', semaforo: 'VERDE', estado_calculo: 'CALCULADO', unidad: 'VECES',
          version_formula: '1.0', formula: 'EFECTIVO / GASTOS', umbral_bueno: '2',
          umbral_regular: '1', mejor_si_mayor: true, fecha_corte: '2026-07-01',
        },
        b: {
          valor: '0.25', semaforo: 'VERDE', estado_calculo: 'CALCULADO', unidad: 'PORCENTAJE',
          version_formula: '2.0', formula: 'EFECTIVO / INGRESOS', umbral_bueno: '0.2',
          umbral_regular: '0.1', mejor_si_mayor: true, fecha_corte: '2026-10-01',
        },
        comparable: false,
        motivo_no_comparable: 'La fórmula cambió entre periodos; los resultados no usan la misma metodología.',
        variacion: null,
        variacion_porcentual: null,
        benchmark: null,
      }],
    })
  })

  it('en YTD compara los acumulados de A y B sin semáforo mensual', async () => {
    vi.mocked(getCompanyFinancialPeriodView).mockResolvedValue({
      vista: 'YTD',
      actual: { desde: '2026-01-01', hasta: '2026-10-01', disponible: true, meses_faltantes: [], valores: {} },
      referencia: { desde: '2026-01-01', hasta: '2026-07-01', disponible: true, meses_faltantes: [], valores: {} },
      montos: [],
      indicadores: [{
        codigo: 'REN_04', factor: 'RENTABILIDAD', nombre: 'Margen neto', unidad: 'PORCENTAJE', mejor_si_mayor: true,
        formula: 'A / B', version_formula: '1', actual: '0.3', estado_actual: 'CALCULADO', anterior: '0.2',
        estado_anterior: 'CALCULADO', comparable: true, motivo_no_comparable: null, variacion: '0.1', variacion_porcentual: '0.5',
      }],
    })
    render(<MemoryRouter><CompararIndicadoresScreen /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('radio', { name: 'YTD' }))

    expect(await screen.findByText('YTD ene–jul 2026 frente a ene–oct 2026')).toBeInTheDocument()
    expect(getCompanyFinancialPeriodView).toHaveBeenCalledWith('company-1', 'YTD', '2026-10-01', '2026-07-01')
    expect(screen.queryByRole('columnheader', { name: /Semáforo B/ })).not.toBeInTheDocument()
  })

  it('explica una discontinuidad y no mezcla sus unidades en el gráfico', async () => {
    render(<MemoryRouter><CompararIndicadoresScreen /></MemoryRouter>)

    expect(await screen.findByText('Liquidez del sector')).toBeInTheDocument()
    expect(screen.getByText(/La fórmula cambió entre periodos/)).toBeInTheDocument()
    expect(screen.getByText(/No hay indicadores con reglas equivalentes/)).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Liquidez del sector:/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Ver fórmulas y referencias'))
    expect(screen.getByText(/A · v1.0: Efectivo y equivalentes ÷ Gastos/)).toBeInTheDocument()
    expect(screen.getByText(/B · v2.0: Efectivo y equivalentes ÷ Ingresos/)).toBeInTheDocument()
  })
})
