import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DetalleObligacionScreen } from './DetalleObligacionScreen'
import type { ObligacionEmpresa } from '@/portal/types'

const portal = vi.hoisted(() => ({
  value: {
    empresaActiva: { id: 'company-1', ruc: '1790000000001' },
    obligacionesEmpresa: {} as Record<string, ObligacionEmpresa[]>,
    serverOwnedCompanyIds: new Set(['company-1']),
    obligationsLoading: false,
    obligationsError: null as string | null,
    refreshCompanyObligations: vi.fn<() => Promise<void>>(),
    marcarObligacionCumplida: vi.fn<() => Promise<{ mensaje: string } | null>>(),
    activarRecordatorioObligacion: vi.fn(),
    desactivarRecordatorioObligacion: vi.fn(),
  },
}))

vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => portal.value }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useParams: () => ({ id: 'obligation-1' }) }))

describe('DetalleObligacionScreen', () => {
  beforeEach(() => {
    portal.value.obligacionesEmpresa = {
      'company-1': [{
        id: 'obligation-1',
        obligacionCodigo: 'IVA_MENSUAL',
        periodo: '2026-10-01',
        fechaLimite: '2026-11-30',
        recordatorioActivo: false,
      }],
    }
    portal.value.obligationsLoading = false
    portal.value.obligationsError = null
    portal.value.refreshCompanyObligations.mockReset().mockResolvedValue(undefined)
    portal.value.marcarObligacionCumplida.mockReset().mockResolvedValue({
      mensaje: 'Cumplimiento registrado según tu declaración.',
    })
    portal.value.activarRecordatorioObligacion.mockReset().mockResolvedValue(undefined)
    portal.value.desactivarRecordatorioObligacion.mockReset().mockResolvedValue(undefined)
  })

  it('reloads a deep-linked obligation missing from the local cache', async () => {
    portal.value.obligacionesEmpresa = { 'company-1': [] }
    render(<DetalleObligacionScreen />)

    await waitFor(() => expect(portal.value.refreshCompanyObligations).toHaveBeenCalledWith('company-1'))
  })

  it('shows the server completion and clarifies it is not verified with SRI', async () => {
    render(<DetalleObligacionScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como cumplida' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Cumplimiento registrado según tu declaración.')
    expect(screen.getByRole('status')).toHaveTextContent('SAFE no verifica la recepción ni aceptación')
  })

  it('keeps the reminder dialog open and shows an error when saving fails', async () => {
    portal.value.activarRecordatorioObligacion.mockRejectedValueOnce(
      new Error('Servicio temporalmente no disponible.'),
    )
    render(<DetalleObligacionScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Configurar recordatorio' }))
    fireEvent.click(screen.getByRole('button', { name: 'Activar recordatorio' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Servicio temporalmente no disponible.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(portal.value.activarRecordatorioObligacion).toHaveBeenCalledWith('company-1', 'obligation-1', 7)
  })
})
