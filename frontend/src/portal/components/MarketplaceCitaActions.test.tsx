import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cancelMarketplaceRequest,
  cancelMyCollaboratorAppointment,
  proposeMarketplaceReschedule,
  proposeMyCollaboratorReschedule,
  respondMarketplaceReschedule,
  respondMyCollaboratorReschedule,
  withdrawMarketplaceReschedule,
  withdrawMyCollaboratorReschedule,
} from '@/api/public'
import { MarketplaceCitaActions } from './MarketplaceCitaActions'

vi.mock('@/api/public', () => ({
  cancelMarketplaceRequest: vi.fn(),
  cancelMyCollaboratorAppointment: vi.fn(),
  proposeMarketplaceReschedule: vi.fn(),
  proposeMyCollaboratorReschedule: vi.fn(),
  respondMarketplaceReschedule: vi.fn(),
  respondMyCollaboratorReschedule: vi.fn(),
  withdrawMarketplaceReschedule: vi.fn(),
  withdrawMyCollaboratorReschedule: vi.fn(),
}))

const proposal = {
  id: 'proposal-1',
  fecha_inicio: '2030-04-05T15:00:00Z',
  fecha_fin: '2030-04-05T16:00:00Z',
  zona_horaria: 'America/Guayaquil',
  motivo: 'Tengo otra cita en el horario original.',
  estado: 'PENDIENTE' as const,
  propuesta_por_mi: false,
}

const cita = {
  fecha_inicio: '2030-04-05T14:00:00Z',
  fecha_fin: '2030-04-05T15:00:00Z',
  zona_horaria: 'America/Guayaquil',
  estado: 'CONFIRMADA' as const,
  reprogramacion_pendiente: null,
}

beforeEach(() => vi.clearAllMocks())

describe('MarketplaceCitaActions', () => {
  it('lets the company cancel an unanswered request and refreshes the shared view', async () => {
    const onUpdated = vi.fn()
    vi.mocked(cancelMarketplaceRequest).mockResolvedValue({} as never)
    render(
      <MarketplaceCitaActions
        party="EMPRESA"
        requestId="request-1"
        requestState="ENVIADA"
        cita={null}
        responseDeadline="2030-04-01T12:00:00Z"
        onUpdated={onUpdated}
      />,
    )

    expect(screen.getByText(/El profesional tiene hasta el/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar solicitud' }))
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'La empresa ya no necesita esta asesoría.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelación' }))

    await waitFor(() => expect(cancelMarketplaceRequest).toHaveBeenCalledWith(
      'request-1', 'La empresa ya no necesita esta asesoría.',
    ))
    expect(onUpdated).toHaveBeenCalledOnce()
  })

  it('lets the collaborator propose a local-time change for a confirmed future appointment', async () => {
    const onUpdated = vi.fn()
    vi.mocked(proposeMyCollaboratorReschedule).mockResolvedValue(proposal)
    render(
      <MarketplaceCitaActions
        party="COLABORADOR"
        requestId="request-2"
        requestState="CONTACTO_LIBERADO"
        cita={cita}
        onUpdated={onUpdated}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Proponer otro horario' }))
    fireEvent.change(screen.getByLabelText('Nueva fecha y hora'), { target: { value: '2030-04-06T10:30' } })
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'La empresa solicitó mover la reunión.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar propuesta' }))

    await waitFor(() => expect(proposeMyCollaboratorReschedule).toHaveBeenCalledWith(
      'request-2', { fecha_local: '2030-04-06T10:30', motivo: 'La empresa solicitó mover la reunión.' },
    ))
    expect(onUpdated).toHaveBeenCalledOnce()
  })

  it('lets the company propose a time change through its own request route', async () => {
    const onUpdated = vi.fn()
    vi.mocked(proposeMarketplaceReschedule).mockResolvedValue({ ...proposal, propuesta_por_mi: true })
    render(
      <MarketplaceCitaActions
        party="EMPRESA"
        requestId="request-company"
        requestState="CONTACTO_LIBERADO"
        cita={cita}
        onUpdated={onUpdated}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Proponer otro horario' }))
    fireEvent.change(screen.getByLabelText('Nueva fecha y hora'), { target: { value: '2030-04-06T10:30' } })
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Necesitamos coordinar la agenda.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar propuesta' }))

    await waitFor(() => expect(proposeMarketplaceReschedule).toHaveBeenCalledWith(
      'request-company', { fecha_local: '2030-04-06T10:30', motivo: 'Necesitamos coordinar la agenda.' },
    ))
    expect(onUpdated).toHaveBeenCalledOnce()
  })

  it('lets the company accept the collaborator’s proposed time', async () => {
    const onUpdated = vi.fn()
    vi.mocked(respondMarketplaceReschedule).mockResolvedValue({ ...proposal, estado: 'ACEPTADA' })
    render(
      <MarketplaceCitaActions
        party="EMPRESA"
        requestId="request-3"
        requestState="CONTACTO_LIBERADO"
        cita={{ ...cita, reprogramacion_pendiente: proposal }}
        onUpdated={onUpdated}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Aceptar horario' }))

    await waitFor(() => expect(respondMarketplaceReschedule).toHaveBeenCalledWith(
      'request-3', 'proposal-1', { aceptar: true },
    ))
    expect(onUpdated).toHaveBeenCalledOnce()
  })

  it('lets the collaborator reject the company’s proposed time with a reason', async () => {
    const onUpdated = vi.fn()
    vi.mocked(respondMyCollaboratorReschedule).mockResolvedValue({ ...proposal, estado: 'RECHAZADA' })
    render(
      <MarketplaceCitaActions
        party="COLABORADOR"
        requestId="request-collaborator"
        requestState="CONTACTO_LIBERADO"
        cita={{ ...cita, reprogramacion_pendiente: { ...proposal, propuesta_por_mi: false } }}
        onUpdated={onUpdated}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'No aceptar' }))
    fireEvent.change(screen.getByLabelText('Por qué no aceptas'), { target: { value: 'Ese horario coincide con otra cita.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar respuesta' }))

    await waitFor(() => expect(respondMyCollaboratorReschedule).toHaveBeenCalledWith(
      'request-collaborator', 'proposal-1', { aceptar: false, motivo: 'Ese horario coincide con otra cita.' },
    ))
    expect(onUpdated).toHaveBeenCalledOnce()
  })

  it('lets a proposal owner withdraw it', async () => {
    const onUpdated = vi.fn()
    vi.mocked(withdrawMyCollaboratorReschedule).mockResolvedValue({ ...proposal, estado: 'RETIRADA' })
    render(
      <MarketplaceCitaActions
        party="COLABORADOR"
        requestId="request-withdraw"
        requestState="CONTACTO_LIBERADO"
        cita={{ ...cita, reprogramacion_pendiente: { ...proposal, propuesta_por_mi: true } }}
        onUpdated={onUpdated}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Retirar propuesta' }))

    await waitFor(() => expect(withdrawMyCollaboratorReschedule).toHaveBeenCalledWith(
      'request-withdraw', 'proposal-1',
    ))
    expect(onUpdated).toHaveBeenCalledOnce()
  })

  it('cancels a collaborator appointment after explaining the already delivered contact access', async () => {
    const onUpdated = vi.fn()
    vi.mocked(cancelMyCollaboratorAppointment).mockResolvedValue({} as never)
    render(
      <MarketplaceCitaActions
        party="COLABORADOR"
        requestId="request-cancel-appointment"
        requestState="CONTACTO_LIBERADO"
        cita={cita}
        onUpdated={onUpdated}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar cita' }))
    expect(screen.getByText(/La empresa ya recibió tus datos de contacto/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'No podré asistir en esa fecha.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cancelación' }))

    await waitFor(() => expect(cancelMyCollaboratorAppointment).toHaveBeenCalledWith(
      'request-cancel-appointment', 'No podré asistir en esa fecha.',
    ))
    expect(onUpdated).toHaveBeenCalledOnce()
  })

  it('keeps a canceled appointment out of future appointment actions', () => {
    render(
      <MarketplaceCitaActions
        party="COLABORADOR"
        requestId="request-4"
        requestState="CANCELADA"
        cita={{ ...cita, estado: 'CANCELADA' }}
        cancellationReason="Cambio de planes"
        onUpdated={vi.fn()}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Cambio de planes')
    expect(screen.queryByRole('button', { name: 'Cancelar cita' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Proponer otro horario' })).not.toBeInTheDocument()
    expect(cancelMyCollaboratorAppointment).not.toHaveBeenCalled()
    expect(withdrawMarketplaceReschedule).not.toHaveBeenCalled()
    expect(withdrawMyCollaboratorReschedule).not.toHaveBeenCalled()
    expect(proposeMarketplaceReschedule).not.toHaveBeenCalled()
    expect(respondMyCollaboratorReschedule).not.toHaveBeenCalled()
  })
})
