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
    refreshCompanyObligation: vi.fn<() => Promise<void>>(),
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
    portal.value.refreshCompanyObligation.mockReset().mockResolvedValue(undefined)
    portal.value.marcarObligacionCumplida.mockReset().mockResolvedValue({
      mensaje: 'Cumplimiento registrado según tu declaración.',
    })
    portal.value.activarRecordatorioObligacion.mockReset().mockResolvedValue(undefined)
    portal.value.desactivarRecordatorioObligacion.mockReset().mockResolvedValue(undefined)
  })

  it('reloads a deep-linked obligation missing from the local cache', async () => {
    portal.value.obligacionesEmpresa = { 'company-1': [] }
    render(<DetalleObligacionScreen />)

    await waitFor(() => expect(portal.value.refreshCompanyObligation).toHaveBeenCalledWith('company-1', 'obligation-1'))
  })

  it('shows the server completion and clarifies it is not verified with SRI', async () => {
    render(<DetalleObligacionScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como cumplida' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Cumplimiento registrado según tu declaración.')
    expect(screen.getByRole('status')).toHaveTextContent('SAFE no verifica la recepción ni aceptación')
  })

  it('shows the applied fiscal cycle and the source date behind a shifted deadline', () => {
    portal.value.obligacionesEmpresa['company-1'][0] = {
      ...portal.value.obligacionesEmpresa['company-1'][0],
      periodo: '2026-07-01',
      periodicidadAplicada: 'SEMESTRAL',
      periodoHasta: '2026-12-31',
      fechaCalculada: '2027-01-18',
      motivoAjuste: 'FIN_DE_SEMANA',
      versionFeriados: 'SRI-2027.1',
      estadoCalculo: 'CALCULADA',
    }

    render(<DetalleObligacionScreen />)

    expect(screen.getByText('Julio de 2026 – Diciembre de 2026')).toBeInTheDocument()
    expect(screen.getByText('Semestral')).toBeInTheDocument()
    expect(screen.getByText('18 ene 2027')).toBeInTheDocument()
    expect(screen.getByText('SRI-2027.1')).toBeInTheDocument()
    expect(screen.getByText(/caía en fin de semana/i)).toBeInTheDocument()
  })

  it('explains that a legacy obligation has no saved calculation source', () => {
    portal.value.obligacionesEmpresa['company-1'][0] = {
      ...portal.value.obligacionesEmpresa['company-1'][0],
      estadoCalculo: 'LEGACY_SIN_VERSION',
      recordatorioActivo: true,
    }

    render(<DetalleObligacionScreen />)

    expect(screen.getByText(/no podemos confirmar la fuente de su fecha/i)).toBeInTheDocument()
    expect(screen.getByText(/Fecha referencial: 30 nov 2026/)).toBeInTheDocument()
    expect(screen.getByText(/no programamos avisos hasta validar la fecha/i)).toBeInTheDocument()
    expect(screen.getByText('No · fecha por validar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Configurar recordatorio' })).not.toBeInTheDocument()
  })

  it('preserves a profile-retired obligation as history without allowing completion or reminders', () => {
    portal.value.obligacionesEmpresa['company-1'][0] = {
      ...portal.value.obligacionesEmpresa['company-1'][0]!,
      retiradaPerfilEn: '2026-12-04',
      motivoRetiro: 'PROFILE_MISMATCH',
    }

    render(<DetalleObligacionScreen />)

    expect(screen.getAllByText('No aplica').length).toBeGreaterThan(0)
    expect(screen.getByRole('note')).toHaveTextContent(/se retiró del calendario/i)
    expect(screen.queryByRole('button', { name: 'Marcar como cumplida' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Configurar recordatorio' })).not.toBeInTheDocument()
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
