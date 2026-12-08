import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCompanyFinancialIndicators, getCompanyFinancialRecord } from '@/api/public'
import type { FinancialDraftRecord } from '@/api/public'
import { DetalleRegistroScreen } from './DetalleRegistroScreen'

const portal = vi.hoisted(() => ({ companyId: 'company-1' }))
const history = vi.hoisted(() => ({ rows: [
  {
    id: '00000000-0000-0000-0000-000000000001', version: 1, estado: 'REEMPLAZADO', creado_en: '2026-11-01T12:00:00Z',
    reemplazado_en: '2026-12-01T12:00:00Z', sustituido_por_version: 2,
  },
  {
    id: '00000000-0000-0000-0000-000000000002', version: 2, estado: 'REEMPLAZADO', creado_en: '2026-12-01T12:01:00Z',
    reemplazado_en: '2026-12-02T12:00:00Z', sustituido_por_version: 3,
  },
  {
    id: '00000000-0000-0000-0000-000000000003', version: 3, estado: 'VIGENTE', creado_en: '2026-12-02T12:01:00Z',
    reemplazado_en: null, sustituido_por_version: null,
  },
]}))

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: portal.companyId, nombre: 'Acme' },
    registrosFinancieros: {},
    companyContextLoading: false,
    companyContextUnavailable: false,
    isReadOnlyTour: false,
  }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCompanyFinancialRecord: vi.fn(),
  getCompanyFinancialRecordHistory: vi.fn().mockResolvedValue(history.rows),
  getCompanyFinancialIndicators: vi.fn(),
}))

function registroActual(): FinancialDraftRecord {
  return {
    id: '00000000-0000-0000-0000-000000000003',
    empresa_id: 'company-1',
    periodo: '2026-10-01',
    version: 3,
    revision_borrador: 1,
    estado: 'VIGENTE',
    cluster: 'SERVICIOS',
    utilidad_neta: '100.00',
    descuadre_balance: '0.00',
    balance_cuadrado: true,
    observaciones: null,
    valores: {
      EFECTIVO: '1000.00',
      CAPITAL_SOCIAL: '1000.00',
      INGRESOS_OPERACIONALES: '100.00',
    },
    periodo_cerrado: true,
    sin_actividad: false,
    cierre_completo: true,
    calidad_datos: 'CIERRE_CONFIRMADO',
  }
}

describe('DetalleRegistroScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getCompanyFinancialRecord).mockResolvedValue(registroActual())
    vi.mocked(getCompanyFinancialIndicators).mockResolvedValue([])
  })

  it('shows indicators the backend computed even if the frontend does not know them', async () => {
    vi.mocked(getCompanyFinancialIndicators).mockResolvedValue([{
      id: 'ind-1', registro_financiero_id: '00000000-0000-0000-0000-000000000003',
      codigo: 'NUEVO_99', factor: 'LIQUIDEZ', nombre: 'Indicador nuevo del catálogo', descripcion: null,
      unidad: 'RATIO', valor: '1.2500', semaforo: 'VERDE', estado_calculo: 'CALCULADO', version_formula: '1',
      formula: 'A / B', magnitudes: [], metadata_snapshot_completa: true, fecha_corte: '2026-10-31',
      umbral_bueno: '1', umbral_regular: '0.5', mejor_si_mayor: true,
    }])
    render(
      <MemoryRouter initialEntries={['/app/financiero/00000000-0000-0000-0000-000000000003']}>
        <Routes>
          <Route path="/app/financiero/:id" element={<DetalleRegistroScreen />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('tab', { name: 'Indicadores (1)' }))
    expect(screen.getByText('Indicador nuevo del catálogo')).toBeInTheDocument()
  })

  it('loads every confirmed version and the replacement dates from a direct record link', async () => {
    render(
      <MemoryRouter initialEntries={['/app/financiero/00000000-0000-0000-0000-000000000003']}>
        <Routes>
          <Route path="/app/financiero/:id" element={<DetalleRegistroScreen />} />
        </Routes>
      </MemoryRouter>,
    )

    const heading = await screen.findByRole('heading', { name: 'Octubre de 2026' })
    expect(heading).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Diagnóstico y versiones/ }))
    const historyHeading = screen.getByRole('heading', { name: 'Historial de versiones' })
    const history = historyHeading.parentElement!
    expect(await within(history).findByText('v1')).toBeInTheDocument()
    expect(within(history).getByText('v2')).toBeInTheDocument()
    expect(within(history).getByText(/Sustituida por v2/)).toBeInTheDocument()
    expect(within(history).getByText(/Sustituida por v3/)).toBeInTheDocument()
  })

  it('shows signed negative equity and reconciles liabilities plus equity to assets', async () => {
    vi.mocked(getCompanyFinancialRecord).mockResolvedValue({
      ...registroActual(),
      valores: {
        EFECTIVO: '100.00',
        CUENTAS_PAGAR: '150.00',
        CAPITAL_SOCIAL: '10.00',
        RESULTADOS_ACUMULADOS: '-60.00',
        INGRESOS_OPERACIONALES: '100.00',
      },
    })
    render(
      <MemoryRouter initialEntries={['/app/financiero/00000000-0000-0000-0000-000000000003']}>
        <Routes>
          <Route path="/app/financiero/:id" element={<DetalleRegistroScreen />} />
        </Routes>
      </MemoryRouter>,
    )

    const breakdown = await screen.findByRole('group', { name: 'Financiamiento con patrimonio negativo' })
    expect(within(breakdown).getByText('Patrimonio (déficit)')).toBeInTheDocument()
    expect(within(breakdown).getByText('-$50')).toBeInTheDocument()
    expect(within(breakdown).getByText('Pasivos + patrimonio')).toBeInTheDocument()
    expect(within(breakdown).getByText('Activo total')).toBeInTheDocument()
  })
})
