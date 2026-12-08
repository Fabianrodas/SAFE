import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  createMarketplaceCheckoutIntent,
  createMarketplaceReservation,
  getMarketplaceAvailability,
  getMarketplacePaymentStatus,
  simulateMarketplacePaymentEvent,
  type MarketplaceAvailabilityResponse,
  type MarketplacePaymentStatusResponse,
  type MarketplaceReservationResponse,
} from '@/api/public'
import type { ColaboradorMarketplace, ServicioProfesional } from '@/portal/types'
import { ReservaModal } from './ReservaModal'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ empresaActiva: { nombre: 'Andes Contables' }, empresaActivaId: 'emp-1' }),
}))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMarketplaceAvailability: vi.fn(),
  createMarketplaceReservation: vi.fn(),
  createMarketplaceCheckoutIntent: vi.fn(),
  getMarketplacePaymentStatus: vi.fn(),
  simulateMarketplacePaymentEvent: vi.fn(),
}))

const profesional = {
  id: 'col-1', nombres: 'Ada', apellidos: 'Lovelace', zonaHoraria: 'America/Guayaquil',
} as ColaboradorMarketplace

const servicios: ServicioProfesional[] = [
  {
    id: 'srv-1', colaboradorId: 'col-1', nombre: 'Revisión tributaria', descripcion: 'Revisión de declaraciones.',
    duracionEstimadaMinutos: 60, tarifaReferencial: 50, modalidad: 'VIRTUAL', activo: true,
  },
  {
    id: 'srv-2', colaboradorId: 'col-1', nombre: 'Plan financiero', descripcion: 'Plan anual.',
    duracionEstimadaMinutos: 90, tarifaReferencial: 80, modalidad: 'PRESENCIAL', activo: true,
  },
]

const disponibilidad: MarketplaceAvailabilityResponse = {
  zona_horaria: 'America/Guayaquil',
  fecha_desde: '2026-10-05',
  fecha_hasta: '2026-11-04',
  dias: [
    {
      fecha: '2026-10-06',
      slots: [
        { hora_inicio: '09:00:00', hora_fin: '10:00:00', ocupado: false },
        { hora_inicio: '10:00:00', hora_fin: '11:00:00', ocupado: true },
      ],
    },
    { fecha: '2026-10-07', slots: [{ hora_inicio: '15:00:00', hora_fin: '16:00:00', ocupado: false }] },
  ],
}

const reserva: MarketplaceReservationResponse = {
  id: 'sol-1', servicio_id: 'srv-1', estado: 'PENDIENTE_PAGO', fecha_preferida: '2026-10-06',
  hora_preferida: '09:00:00', descripcion: 'Necesito revisar mi IVA.', monto_cotizado: '50.00', moneda: 'USD',
  nombre_servicio: 'Revisión tributaria', descripcion_servicio: 'Revisión de declaraciones.',
  duracion_estimada_minutos: 60, modalidad: 'VIRTUAL', zona_horaria: 'America/Guayaquil',
  hold_expira_at: '2026-10-04T15:10:00Z', created_at: '2026-10-04T15:00:00Z',
}

const pago = {
  id: 'pay-1', estado: 'PENDIENTE' as const, monto: '50.00', moneda: 'USD' as const, comision_porcentaje: '10.00',
  comision: '5.00', neto_profesional: '45.00', proveedor: 'SAFE_MOCK' as const,
  fecha_intento: '2026-10-04T15:00:00Z', fecha_confirmacion: null, contacto_liberado_at: null,
}

const pendiente: MarketplacePaymentStatusResponse = {
  solicitud_id: 'sol-1', solicitud_estado: 'PENDIENTE_PAGO', hold_expira_at: reserva.hold_expira_at ?? '',
  hold_vigente: true, simulacion_permitida: true, pago,
}

const enviada: MarketplacePaymentStatusResponse = {
  ...pendiente, solicitud_estado: 'ENVIADA',
  pago: { ...pago, estado: 'APROBADO', fecha_confirmacion: '2026-10-04T15:01:00Z' },
}

type Usuario = ReturnType<typeof userEvent.setup>

function montar(onCerrar = vi.fn()) {
  render(<ReservaModal abierto profesional={profesional} servicios={servicios} onCerrar={onCerrar} />)
  return onCerrar
}

async function irAAgenda(user: Usuario) {
  await user.click(screen.getByRole('button', { name: 'Continuar' }))
  await screen.findByRole('group', { name: 'Fechas disponibles' })
}

async function completarAgenda(user: Usuario) {
  const horarios = screen.getByRole('group', { name: 'Horarios disponibles' })
  await user.click(within(horarios).getAllByRole('button').find((boton) => !boton.hasAttribute('disabled'))!)
  await user.type(screen.getByLabelText(/Describe tu necesidad/), 'Necesito revisar mi IVA.')
  await user.click(screen.getByRole('button', { name: 'Revisar solicitud' }))
}

describe('ReservaModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getMarketplaceAvailability).mockResolvedValue(disponibilidad)
    vi.mocked(createMarketplaceReservation).mockResolvedValue(reserva)
    vi.mocked(createMarketplaceCheckoutIntent).mockResolvedValue(pendiente)
    vi.mocked(getMarketplacePaymentStatus).mockResolvedValue(pendiente)
    vi.mocked(simulateMarketplacePaymentEvent).mockResolvedValue(enviada)
  })

  it('preselecciona el primer servicio y pide su disponibilidad al abrir', async () => {
    const user = userEvent.setup()
    montar()
    expect(screen.getByRole('button', { name: /Revisión tributaria/ })).toHaveAttribute('aria-pressed', 'true')
    await irAAgenda(user)
    expect(getMarketplaceAvailability).toHaveBeenCalledWith('col-1', { serviceId: 'srv-1', dias: 30 })
  })

  it('lleva el foco al título del paso nuevo', async () => {
    const user = userEvent.setup()
    montar()
    await irAAgenda(user)
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Elige fecha y hora preferidas' })).toHaveFocus(),
    )
  })

  it('cambiar de servicio pide la disponibilidad del servicio nuevo', async () => {
    const user = userEvent.setup()
    montar()
    await user.click(screen.getByRole('button', { name: /Plan financiero/ }))
    await irAAgenda(user)
    expect(getMarketplaceAvailability).toHaveBeenLastCalledWith('col-1', { serviceId: 'srv-2', dias: 30 })
  })

  it('exige hora y descripción antes de revisar, y deshabilita los horarios ocupados', async () => {
    const user = userEvent.setup()
    montar()
    await irAAgenda(user)
    const horarios = screen.getByRole('group', { name: 'Horarios disponibles' })
    expect(within(horarios).getAllByRole('button').some((boton) => boton.hasAttribute('disabled'))).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Revisar solicitud' }))
    expect(screen.getByText('Elige una hora disponible para continuar.')).toBeInTheDocument()
    expect(screen.getByText('Describe brevemente tu necesidad para continuar.')).toBeInTheDocument()
  })

  it('envía la solicitud, muestra el pago y termina en éxito con el pago simulado', async () => {
    const user = userEvent.setup()
    const onCerrar = montar()
    await irAAgenda(user)
    await completarAgenda(user)

    expect(await screen.findByRole('heading', { name: 'Confirma tu solicitud' })).toBeInTheDocument()
    expect(screen.getByText('Andes Contables')).toBeInTheDocument()
    expect(screen.getByText('Necesito revisar mi IVA.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    expect(await screen.findByRole('heading', { name: 'Confirma el pago de tu solicitud' })).toBeInTheDocument()
    expect(createMarketplaceReservation).toHaveBeenCalledWith(
      'col-1',
      { servicio_id: 'srv-1', fecha_preferida: '2026-10-06', hora_preferida: '09:00', descripcion: 'Necesito revisar mi IVA.' },
      expect.any(String),
    )

    await user.click(screen.getByRole('button', { name: 'Simular pago aprobado' }))
    expect(await screen.findByRole('heading', { name: 'Solicitud enviada al profesional' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('envía una solicitud gratuita sin abrir un cobro', async () => {
    vi.mocked(createMarketplaceReservation).mockResolvedValueOnce({
      ...reserva,
      estado: 'ENVIADA',
      monto_cotizado: '0.00',
      hold_expira_at: null,
    } as unknown as MarketplaceReservationResponse)
    const user = userEvent.setup()
    montar()
    await irAAgenda(user)
    await completarAgenda(user)
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))

    expect(await screen.findByRole('heading', { name: 'Solicitud enviada al profesional' })).toBeInTheDocument()
    expect(screen.getByText('SOLICITUD GRATUITA · ENVIADA')).toBeInTheDocument()
    expect(createMarketplaceCheckoutIntent).not.toHaveBeenCalled()
    expect(simulateMarketplacePaymentEvent).not.toHaveBeenCalled()
  })

  it('explica que un pago tardío se devolvió y no ofrece repetirlo', async () => {
    vi.mocked(simulateMarketplacePaymentEvent).mockResolvedValueOnce({
      ...pendiente,
      hold_vigente: false,
      pago: { ...pago, estado: 'REEMBOLSADO', fecha_confirmacion: '2026-10-04T15:11:00Z' },
    })
    const user = userEvent.setup()
    montar()
    await irAAgenda(user)
    await completarAgenda(user)
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    await screen.findByRole('heading', { name: 'Confirma el pago de tu solicitud' })

    await user.click(screen.getByRole('button', { name: 'Simular pago aprobado' }))

    expect(await screen.findByText('PAGO DEVUELTO')).toBeInTheDocument()
    expect(screen.getByText(/la devolución quedó registrada/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Simular pago aprobado' })).not.toBeInTheDocument()
  })

  it('deja de consultar el pago cuando la solicitud caducó', async () => {
    vi.mocked(getMarketplacePaymentStatus).mockResolvedValue({ ...pendiente, solicitud_estado: 'CADUCADA', hold_vigente: false })
    const user = userEvent.setup()
    montar()
    await irAAgenda(user)
    await completarAgenda(user)
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    await screen.findByRole('heading', { name: 'Confirma el pago de tu solicitud' })
    await waitFor(() => expect(getMarketplacePaymentStatus).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 300))
    const consultas = vi.mocked(getMarketplacePaymentStatus).mock.calls.length

    // El sondeo repite cada 2,5 s mientras el pago sigue en curso.
    await new Promise((resolve) => setTimeout(resolve, 2700))
    expect(getMarketplacePaymentStatus).toHaveBeenCalledTimes(consultas)
  })

  it('permite reintentar la consulta de horarios cuando falla', async () => {
    vi.mocked(getMarketplaceAvailability).mockRejectedValueOnce(new Error('Sin conexión'))
    const user = userEvent.setup()
    montar()
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('No pudimos consultar los horarios. Puedes intentarlo nuevamente.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar solicitud' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Reintentar horarios' }))
    expect(await screen.findByRole('group', { name: 'Fechas disponibles' })).toBeInTheDocument()
    expect(getMarketplaceAvailability).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Revisar solicitud' })).toBeEnabled()
  })

  it('avisa cuando no hay fechas con horarios libres y no deja continuar', async () => {
    vi.mocked(getMarketplaceAvailability).mockResolvedValue({
      ...disponibilidad,
      dias: [{ fecha: '2026-10-06', slots: [{ hora_inicio: '09:00:00', hora_fin: '10:00:00', ocupado: true }] }],
    })
    const user = userEvent.setup()
    montar()
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(
      await screen.findByText('No encontramos fechas con horarios seleccionables durante los próximos 30 días.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Fechas disponibles' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar solicitud' })).toBeDisabled()
  })

  it('cierra con Escape', async () => {
    const user = userEvent.setup()
    const onCerrar = montar()
    await user.keyboard('{Escape}')
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })
})
