import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  acceptMyCollaboratorRequest,
  getMyCollaboratorRequest,
  getMyCollaboratorRequests,
  rejectMyCollaboratorRequest,
  type CollaboratorRequestDto,
  type CollaboratorRequestsPage,
} from '@/api/public'
import { ApiRequestError } from '@/api/client'
import { SolicitudesScreen } from './SolicitudesScreen'

const auth = vi.hoisted(() => ({ user: { userId: 'collaborator-a', role: 'COLABORADOR' } as { userId: string; role: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', () => ({
  acceptMyCollaboratorRequest: vi.fn(),
  getMyCollaboratorRequest: vi.fn(),
  getMyCollaboratorRequests: vi.fn(),
  rejectMyCollaboratorRequest: vi.fn(),
}))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ solicitudesColaborador: [], citasColaborador: [], serviciosColaborador: [] }),
}))

const request: CollaboratorRequestDto = {
  id: 'request-1', estado: 'ENVIADA', fecha_preferida: '2030-04-05', hora_preferida: '09:30:00',
  descripcion: 'Revisar el flujo de caja del próximo trimestre.', monto_cotizado: '67.25', moneda: 'USD',
  created_at: '2030-03-30T09:00:00Z', fecha_respuesta: null, respuesta_expira_at: null,
  motivo_rechazo: null, motivo_cancelacion: null,
  contacto_liberado_at: null, conflicto_horario: false,
  empresa: { nombre: 'Acme Ecuador', contacto: null },
  servicio: {
    id: 'service-1', nombre: 'Diagnóstico financiero', descripcion: 'Revisión inicial.',
    duracion_estimada_minutos: 60, modalidad: 'VIRTUAL',
  },
  cita: null,
}
const page: CollaboratorRequestsPage = { items: [request], total: 1, page: 1, page_size: 50, total_pages: 1 }

function renderRoute(path = '/app/solicitudes') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app/solicitudes" element={<SolicitudesScreen />} />
        <Route path="/app/solicitudes/:solicitudId" element={<SolicitudesScreen />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SolicitudesScreen backend integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { userId: 'collaborator-a', role: 'COLABORADOR' }
    vi.mocked(getMyCollaboratorRequests).mockResolvedValue(page)
    vi.mocked(getMyCollaboratorRequest).mockResolvedValue(request)
    vi.mocked(acceptMyCollaboratorRequest).mockResolvedValue(request)
    vi.mocked(rejectMyCollaboratorRequest).mockResolvedValue(request)
  })

  it('renders owned pending/history data and response actions without private company data', async () => {
    renderRoute()
    expect(await screen.findAllByText('Diagnóstico financiero')).toHaveLength(2)
    expect(screen.getAllByText('Acme Ecuador').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('button', { name: 'Ver detalles' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aceptar solicitud' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rechazar solicitud' })).toBeInTheDocument()
    expect(screen.queryByText(/@/)).not.toBeInTheDocument()
    expect(screen.getByText('No tienes citas próximas.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(await screen.findByText('Revisar el flujo de caja del próximo trimestre.')).toBeInTheDocument()
    expect(getMyCollaboratorRequest).toHaveBeenCalledWith('request-1')
    expect(screen.queryByText('RUC')).not.toBeInTheDocument()
    expect(screen.queryByText('Contacto liberado')).not.toBeInTheDocument()
  })

  it('shows company email only when the server returns released contact', async () => {
    vi.mocked(getMyCollaboratorRequest).mockResolvedValueOnce({
      ...request,
      estado: 'CONTACTO_LIBERADO',
      contacto_liberado_at: '2030-04-01T11:00:00Z',
      empresa: { nombre: 'Acme Ecuador', contacto: { correo: 'contacto@acme.example', telefono: null } },
      cita: {
        id: 'appointment-1', fecha_inicio: '2030-04-05T09:30:00Z', fecha_fin: '2030-04-05T10:30:00Z',
        zona_horaria: 'America/Guayaquil',
        modalidad: 'VIRTUAL', estado: 'CONFIRMADA', enlace_reunion: 'https://meet.example/session', ubicacion: null,
        reprogramacion_pendiente: null,
      },
    })
    renderRoute('/app/solicitudes/request-1')
    expect(await screen.findByText('contacto@acme.example')).toBeInTheDocument()
    expect(screen.getAllByText('Contacto liberado').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Cita confirmada')).toBeInTheDocument()
    expect(screen.getByText('Confirmada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir enlace de reunión' })).toHaveAttribute(
      'rel', 'noopener noreferrer',
    )
  })

  it('blocks acceptance and explains how to resolve a paid slot conflict', async () => {
    const conflicted: CollaboratorRequestDto = { ...request, conflicto_horario: true }
    vi.mocked(getMyCollaboratorRequests).mockResolvedValueOnce({
      ...page,
      items: [conflicted],
    })
    vi.mocked(getMyCollaboratorRequest).mockResolvedValueOnce(conflicted)
    renderRoute()

    expect(await screen.findByText(/Este horario coincide con otra reserva o cita/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aceptar solicitud' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rechazar solicitud' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(/todavía no se puede aceptar/i)
    expect(screen.queryByRole('button', { name: 'Aceptar solicitud' })).not.toBeInTheDocument()
  })

  it('does not render an active meeting link for an insecure URL', async () => {
    vi.mocked(getMyCollaboratorRequest).mockResolvedValueOnce({
      ...request,
      estado: 'CONTACTO_LIBERADO',
      contacto_liberado_at: '2030-04-01T11:00:00Z',
      empresa: { nombre: 'Acme Ecuador', contacto: { correo: null, telefono: null } },
      cita: {
        id: 'appointment-1', fecha_inicio: '2030-04-05T09:30:00Z', fecha_fin: '2030-04-05T10:30:00Z',
        zona_horaria: 'America/Guayaquil',
        modalidad: 'VIRTUAL', estado: 'CONFIRMADA', enlace_reunion: 'http://meet.example/session', ubicacion: null,
        reprogramacion_pendiente: null,
      },
    })
    renderRoute('/app/solicitudes/request-1')
    expect(await screen.findByText('Cita confirmada')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Abrir enlace de reunión' })).not.toBeInTheDocument()
  })

  it('keeps a private deep link generic and lets the user retry a recoverable error', async () => {
    vi.mocked(getMyCollaboratorRequest)
      .mockRejectedValueOnce(new Error('No encontramos esta solicitud.'))
      .mockResolvedValueOnce(request)
    renderRoute('/app/solicitudes/foreign-request')
    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos esta solicitud.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Diagnóstico financiero'))
    expect(getMyCollaboratorRequest).toHaveBeenCalledTimes(2)
  })

  it('accepts through the backend and displays the confirmed release before closing', async () => {
    renderRoute()
    await screen.findByRole('button', { name: 'Aceptar solicitud' })
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar solicitud' }))
    expect(await screen.findByRole('dialog', { name: 'Aceptar solicitud' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('Contacto liberado')).toBeInTheDocument()
    expect(acceptMyCollaboratorRequest).toHaveBeenCalledWith('request-1', undefined)
    expect(getMyCollaboratorRequests).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Solicitud aceptada' })).not.toBeInTheDocument())
  })

  it('saves a secure virtual meeting link when accepting a request', async () => {
    renderRoute()
    await screen.findByRole('button', { name: 'Aceptar solicitud' })
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar solicitud' }))
    const meetingLink = await screen.findByLabelText('Enlace de reunión (opcional)')
    fireEvent.change(meetingLink, { target: { value: 'https://meet.example/safe-session' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    await screen.findByText('Contacto liberado')
    expect(acceptMyCollaboratorRequest).toHaveBeenCalledWith('request-1', {
      enlace_reunion: 'https://meet.example/safe-session',
    })
  })

  it('requires a meeting location when accepting an in-person service', async () => {
    const presencial: CollaboratorRequestDto = {
      ...request,
      servicio: { ...request.servicio, modalidad: 'PRESENCIAL' },
    }
    vi.mocked(getMyCollaboratorRequests).mockResolvedValueOnce({ ...page, items: [presencial] })
    vi.mocked(getMyCollaboratorRequest).mockResolvedValueOnce(presencial)
    vi.mocked(acceptMyCollaboratorRequest).mockResolvedValueOnce(presencial)
    renderRoute()
    await screen.findByRole('button', { name: 'Aceptar solicitud' })
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar solicitud' }))
    const location = await screen.findByLabelText('Lugar de encuentro (obligatorio)')
    fireEvent.change(location, { target: { value: 'Av. Amazonas y Naciones Unidas, Quito' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    await screen.findByText('Contacto liberado')
    expect(acceptMyCollaboratorRequest).toHaveBeenCalledWith('request-1', {
      ubicacion: 'Av. Amazonas y Naciones Unidas, Quito',
    })
  })

  it('rejects an insecure meeting link before sending the acceptance', async () => {
    renderRoute()
    await screen.findByRole('button', { name: 'Aceptar solicitud' })
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar solicitud' }))
    const meetingLink = await screen.findByLabelText('Enlace de reunión (opcional)')
    fireEvent.change(meetingLink, { target: { value: 'http://meet.example/safe-session' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/https/i)
    expect(acceptMyCollaboratorRequest).not.toHaveBeenCalled()
  })

  it('keeps the rejection draft after a recoverable backend error', async () => {
    vi.mocked(rejectMyCollaboratorRequest)
      .mockRejectedValueOnce(new Error('Ese horario ya no está disponible.'))
      .mockResolvedValueOnce({ ...request, estado: 'RECHAZADA', motivo_rechazo: 'Necesito reagendar esta solicitud.' })
    renderRoute()
    await screen.findByRole('button', { name: 'Rechazar solicitud' })
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar solicitud' }))
    const motivo = await screen.findByLabelText('Motivo de rechazo (obligatorio)')
    fireEvent.change(motivo, { target: { value: 'Necesito reagendar esta solicitud.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese horario ya no está disponible.')
    expect(motivo).toHaveValue('Necesito reagendar esta solicitud.')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rechazar solicitud' })).not.toBeInTheDocument())
    expect(rejectMyCollaboratorRequest).toHaveBeenNthCalledWith(
      1, 'request-1', 'Necesito reagendar esta solicitud.',
    )
    expect(rejectMyCollaboratorRequest).toHaveBeenCalledTimes(2)
  })

  it('sin perfil muestra la guía de postulación en lugar del error y de Actualizar', async () => {
    vi.mocked(getMyCollaboratorRequests).mockRejectedValue(new ApiRequestError('El perfil de colaborador no está disponible para esta cuenta.', 'COLLABORATOR_PROFILE_UNAVAILABLE', 403))
    renderRoute()
    expect(await screen.findByRole('heading', { name: 'Tu perfil profesional aún no está activo' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Solicitudes y citas' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mi postulación' })).toHaveAttribute('href', '/postulacion')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actualizar/ })).not.toBeInTheDocument()
  })
})
