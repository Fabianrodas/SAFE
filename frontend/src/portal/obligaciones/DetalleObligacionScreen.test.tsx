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

function fechaEnDias(dias: number): string {
  const fecha = new Date()
  fecha.setDate(fecha.getDate() + dias)
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
}

describe('DetalleObligacionScreen', () => {
  beforeEach(() => {
    portal.value.obligacionesEmpresa = {
      'company-1': [{
        id: 'obligation-1',
        obligacionCodigo: 'IVA_MENSUAL',
        periodo: '2026-10-01',
        fechaLimite: fechaEnDias(30),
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
    expect(screen.getAllByText(/Fecha referencial/).length).toBeGreaterThan(0)
    expect(screen.getByText(/no programamos avisos hasta validar la fecha/i)).toBeInTheDocument()
    expect(screen.getByText('No · fecha por validar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Configurar recordatorio' })).not.toBeInTheDocument()
  })

  it('does not present an unreviewed legacy amount as a confirmed estimate', () => {
    portal.value.obligacionesEmpresa['company-1'][0] = {
      ...portal.value.obligacionesEmpresa['company-1'][0]!,
      baseCalculo: 100,
      montoEstimado: 400,
      estadoMonto: 'PENDIENTE_REVISION',
    }

    render(<DetalleObligacionScreen />)

    expect(screen.getAllByText('Pendiente de revisión').length).toBeGreaterThan(0)
    expect(screen.queryByText('$400.00')).not.toBeInTheDocument()
  })

  it('shows the period, source, inputs and rounding used for a confirmed estimate', () => {
    portal.value.obligacionesEmpresa['company-1'][0] = {
      ...portal.value.obligacionesEmpresa['company-1'][0]!,
      baseCalculo: 100,
      montoEstimado: 15,
      estadoMonto: 'ESTIMADO',
      trazaMonto: {
        periodo_desde: '2026-01-01',
        periodo_hasta: '2026-01-31',
        regla: { nombre: 'IVA aprobado', revision: 'revision-4', vigente_desde: '2026-01-01', vigente_hasta: null },
        fuente_normativa: { nombre: 'Normativa de prueba', url: 'https://www.sri.gob.ec/normativa' },
        datos_financieros: [{ nombre: 'Ventas del mes', valor: '100', unidad: 'USD', periodo_desde: '2026-01-01', periodo_hasta: '2026-01-01', versiones: [1] }],
        parametros: [{ nombre: 'Tasa de prueba', valor: '0.15', unidad: 'proporción', fuente: 'https://www.sri.gob.ec/tasa' }],
        resultado_sin_redondear: '15.00',
        redondeo: 'USD a centavos con redondeo comercial',
      },
    }

    render(<DetalleObligacionScreen />)

    expect(screen.getByText(/estimación basada en datos cerrados/i)).toHaveTextContent(/enero de 2026/i)
    expect(screen.getByRole('link', { name: 'Normativa de prueba' })).toHaveAttribute('href', 'https://www.sri.gob.ec/normativa')
    expect(screen.getByText(/Ventas del mes:/)).toBeInTheDocument()
    expect(screen.getByText(/Tasa de prueba:/)).toBeInTheDocument()
    expect(screen.getByText(/redondeo comercial/i)).toBeInTheDocument()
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

  it('lets an active reminder change its lead time without allowing a date already passed', () => {
    portal.value.obligacionesEmpresa['company-1'][0] = {
      ...portal.value.obligacionesEmpresa['company-1'][0]!,
      fechaLimite: fechaEnDias(3),
      recordatorioActivo: true,
      diasAnticipacion: 7,
    }

    render(<DetalleObligacionScreen />)

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar anticipación' }))

    const dialog = screen.getByRole('dialog')
    const input = screen.getByLabelText(/número de días personalizado/i)
    expect(input).toHaveAttribute('max', '3')
    expect(input).toHaveValue(3)
    expect(screen.queryByRole('button', { name: '5 días' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar recordatorio' })).toBeInTheDocument()
    expect(dialog).toBeInTheDocument()
  })
})
