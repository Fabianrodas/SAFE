import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCompanyFinancialRecordComparison, getMyFinancialRecords } from '@/api/public'
import type { FinancialDraftRecord } from '@/api/public'
import { CompararPeriodosScreen } from './CompararPeriodosScreen'

const portal = vi.hoisted(() => ({ companyId: 'company-1' }))

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: portal.companyId, nombre: 'Acme' },
    registrosFinancieros: {},
    companyContextLoading: false,
    companyContextUnavailable: false,
  }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMyFinancialRecords: vi.fn(),
  getCompanyFinancialRecordComparison: vi.fn(),
}))

function registro(
  id: string,
  periodo: string,
  version: number,
  estado: FinancialDraftRecord['estado'],
): FinancialDraftRecord {
  return {
    id,
    empresa_id: 'company-1',
    periodo,
    version,
    revision_borrador: 1,
    estado,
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

describe('CompararPeriodosScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getMyFinancialRecords).mockResolvedValue([
      registro('october-v1', '2026-10-01', 1, 'REEMPLAZADO'),
      registro('october-v2', '2026-10-01', 2, 'REEMPLAZADO'),
      registro('october-v3', '2026-10-01', 3, 'VIGENTE'),
      registro('september-v1', '2026-09-01', 1, 'VIGENTE'),
    ])
    vi.mocked(getCompanyFinancialRecordComparison).mockResolvedValue({ indicadores: [] } as never)
  })

  it('starts with two different months and only their current versions', async () => {
    render(<MemoryRouter><CompararPeriodosScreen /></MemoryRouter>)

    const selectors = await screen.findAllByRole('combobox')
    await waitFor(() => expect(selectors[0]).toHaveValue('september-v1'))

    expect(selectors[1]).toHaveValue('october-v3')
    expect(screen.getByText(/Septiembre de 2026 \(v1\) frente a Octubre de 2026 \(v3\)/)).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(4)
    expect(screen.queryByRole('option', { name: /octubre de 2026 \(v[12]\)/i })).not.toBeInTheDocument()
  })
})
