import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps, ReactNode } from 'react'
import { ObligacionesScreen } from './ObligacionesScreen'
import type { ObligacionEmpresa } from '@/portal/types'

const portal = vi.hoisted(() => ({
  value: {
    empresaActiva: { id: 'company-1', ruc: '1790000000001' },
    obligacionesEmpresa: {} as Record<string, ObligacionEmpresa[]>,
    serverOwnedCompanyIds: new Set(['company-1']),
    obligationsLoading: false,
    obligationsError: null as string | null,
    refreshCompanyObligations: vi.fn<(companyId: string, dueStart?: string, dueEnd?: string) => Promise<void>>(),
    generateCompanyObligations: vi.fn<() => Promise<{ created_count: number; recalculated_count: number; existing_count: number; skipped: { codigo: string; reason: string }[] }>>(),
  },
}))

vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => portal.value }))
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
  Link: ({ to, children, ...props }: { to: string; children: ReactNode } & Omit<ComponentProps<'a'>, 'href'>) => (
    <a href={to} {...props}>{children}</a>
  ),
}))

describe('ObligacionesScreen', () => {
  beforeEach(() => {
    portal.value.obligacionesEmpresa = { 'company-1': [] }
    portal.value.obligationsLoading = false
    portal.value.obligationsError = null
    portal.value.refreshCompanyObligations.mockReset().mockResolvedValue(undefined)
    portal.value.generateCompanyObligations.mockReset().mockResolvedValue({
      created_count: 0,
      recalculated_count: 0,
      existing_count: 0,
      skipped: [{ codigo: 'IVA_MENSUAL', reason: 'No hay una regla revisada y vigente.' }],
    })
  })

  it('loads server obligations and explains when no reviewed rule can generate a calendar', async () => {
    render(<ObligacionesScreen />)

    await waitFor(() => expect(portal.value.refreshCompanyObligations).toHaveBeenCalledWith('company-1'))
    fireEvent.click(screen.getByRole('button', { name: 'Generar calendario' }))

    await waitFor(() => expect(portal.value.generateCompanyObligations).toHaveBeenCalledWith('company-1'))
    expect(await screen.findByText(/No se generaron obligaciones/)).toBeInTheDocument()
    expect(screen.getByText(/No hay una regla revisada y vigente/)).toBeInTheDocument()
  })

  it('shows a recoverable server loading error', async () => {
    portal.value.obligationsError = 'No pudimos cargar las obligaciones.'
    render(<ObligacionesScreen />)

    expect(screen.getByText('No pudimos cargar las obligaciones.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(portal.value.refreshCompanyObligations).toHaveBeenCalledWith('company-1')
  })

  it('does not report 100% compliance when there are no past obligations to evaluate', () => {
    render(<ObligacionesScreen />)

    expect(screen.getByText('Sin obligaciones para el periodo')).toBeInTheDocument()
    expect(screen.queryByText('100%')).not.toBeInTheDocument()
  })

  it('sums all visible confirmed amounts and counts unknown amounts without treating them as zero', () => {
    const date = (offset: number) => {
      const value = new Date()
      value.setDate(value.getDate() + offset)
      return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
    }
    const makeObligation = (
      id: string,
      estadoMonto: ObligacionEmpresa['estadoMonto'],
      diasHastaVencimiento: number,
      montoEstimado?: number,
    ): ObligacionEmpresa => ({
      id,
      obligacionCodigo: 'IVA_MENSUAL',
      periodo: '2026-12-01',
      fechaLimite: date(diasHastaVencimiento),
      estadoCalculo: 'CALCULADA',
      estadoMonto,
      ...(montoEstimado === undefined ? {} : { montoEstimado }),
      recordatorioActivo: false,
    })
    portal.value.obligacionesEmpresa = {
      'company-1': [
        makeObligation('estimated', 'ESTIMADO', -1, 125.5),
        makeObligation('zero', 'CERO_COMPROBADO', -2, 0),
        makeObligation('missing', 'SIN_DATOS_PARA_ESTIMAR', -3),
        makeObligation('review', 'PENDIENTE_REVISION', -4, 400),
        { ...makeObligation('not-applicable', 'NO_APLICA', -5, 30), estadoPersistido: 'NO_APLICA' },
      ],
    }

    render(<ObligacionesScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Vista de lista' }))

    expect(screen.getByLabelText('Resumen de montos visibles')).toHaveTextContent('4 obligaciones')
    expect(screen.getByLabelText('Resumen de montos visibles')).toHaveTextContent('$125,50')
    expect(screen.getByLabelText('Resumen de montos visibles')).toHaveTextContent('2 sin monto confirmado')
    expect(screen.getByLabelText('Resumen de montos vencidos')).toHaveTextContent('$125,50')
    expect(screen.getByLabelText('Resumen de montos vencidos')).toHaveTextContent('2 sin monto confirmado')
    expect(screen.getByText('Sin datos para estimar')).toBeInTheDocument()
    expect(screen.getByText('Pendiente de revisión')).toBeInTheDocument()
    expect(screen.getAllByText('No aplica').length).toBeGreaterThan(0)
  })

  it('loads obligations when navigating outside the initially loaded due-date window', async () => {
    const now = new Date()
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const lastDay = new Date(previous.getFullYear(), previous.getMonth() + 1, 0)
    const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    render(<ObligacionesScreen />)

    fireEvent.click(screen.getByRole('button', { name: 'Mes anterior' }))

    await waitFor(() => expect(portal.value.refreshCompanyObligations).toHaveBeenLastCalledWith(
      'company-1',
      iso(previous),
      iso(lastDay),
    ))
  })

  it('offers a retry when calendar generation fails', async () => {
    portal.value.generateCompanyObligations
      .mockRejectedValueOnce(new Error('Servicio temporalmente no disponible.'))
      .mockResolvedValueOnce({ created_count: 0, recalculated_count: 0, existing_count: 0, skipped: [] })
    render(<ObligacionesScreen />)

    fireEvent.click(screen.getByRole('button', { name: 'Generar calendario' }))
    const error = await screen.findByRole('alert')
    expect(error).toHaveTextContent('Servicio temporalmente no disponible.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Tu calendario ya está al día')
  })
})
