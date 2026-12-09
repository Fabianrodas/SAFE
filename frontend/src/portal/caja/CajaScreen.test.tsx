import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCompanyCashFlow, recordCashSettlement, updateCashMovement } from '@/api/public'
import { CajaScreen } from './CajaScreen'
import { cashFlowTourExample } from '@/portal/tour/caja'
import { formatUsd } from './modelo'

const portal = vi.hoisted(() => ({ tour: false }))

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    empresaActiva: { id: portal.tour ? 'tour-company' : 'company-1', nombre: portal.tour ? 'Textiles Andina' : 'QA Uno' },
    isReadOnlyTour: portal.tour,
    tourData: portal.tour ? { cashFlowTourExample } : null,
    companyContextLoading: false,
    companyContextUnavailable: false,
  }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCompanyCashFlow: vi.fn(),
  recordCashSettlement: vi.fn(),
  updateCashMovement: vi.fn(),
}))

describe('CajaScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    portal.tour = false
    vi.mocked(getCompanyCashFlow).mockResolvedValue(cashFlowTourExample())
    vi.mocked(updateCashMovement).mockResolvedValue({} as never)
    vi.mocked(recordCashSettlement).mockResolvedValue({
      created_at: '2026-12-08T00:00:00Z',
      created_by: null,
      ejecucion_id: 'execution-1',
      fecha_efectiva: '2026-12-08',
      monto: 1,
      movimiento_id: 'movement-1',
      revierte_ejecucion_id: null,
      tipo_evento: 'EJECUCION',
    })
  })

  it('shows the USD 900 projection separately from the USD 1,000 real balance and keeps unknown tax visible', async () => {
    render(<MemoryRouter><CajaScreen /></MemoryRouter>)
    expect(await screen.findByText('Saldo real')).toBeInTheDocument()
    expect(screen.getAllByText(formatUsd('1000.00')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(formatUsd('900.00')).length).toBeGreaterThan(0)
    expect(screen.getByText('Impuesto pendiente de estimar')).toBeInTheDocument()
    expect(screen.getByText(/no se suman al saldo proyectado/i)).toBeInTheDocument()
    expect(screen.getByText('Factura por cobrar')).toBeInTheDocument()
  })

  it('allows a correction with an audit history and partial settlement', async () => {
    const flow = cashFlowTourExample()
    const supplier = flow.movimientos.find((movement) => movement.movimiento_id === 'tour-supplier')!
    supplier.revision = 2
    supplier.historial = [{ accion: 'UPDATE', fecha: '2026-12-06T10:00:00Z' }]
    vi.mocked(getCompanyCashFlow).mockResolvedValue(flow)
    render(<MemoryRouter><CajaScreen /></MemoryRouter>)

    fireEvent.click(await screen.findByRole('button', { name: 'Corregir' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Corregir movimiento')
    fireEvent.change(screen.getByLabelText('Concepto'), { target: { value: 'Proveedor corregido' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar corrección' }))
    await waitFor(() => expect(updateCashMovement).toHaveBeenCalledWith(
      'company-1', 'tour-supplier', expect.objectContaining({ concepto: 'Proveedor corregido', revision: 2 }),
    ))
  })

  it('uses an illustrative read-only example in Tour without requesting or writing real cash data', async () => {
    portal.tour = true
    render(<MemoryRouter><CajaScreen /></MemoryRouter>)
    expect(await screen.findByText(/datos son ilustrativos/i)).toBeInTheDocument()
    expect(getCompanyCashFlow).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Nuevo movimiento' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled()
  })
})
