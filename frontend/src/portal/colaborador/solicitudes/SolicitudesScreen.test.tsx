import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getMyCollaboratorRequest,
  getMyCollaboratorRequests,
  type CollaboratorRequestDto,
  type CollaboratorRequestsPage,
} from '@/api/public'
import { SolicitudesScreen } from './SolicitudesScreen'

const auth = vi.hoisted(() => ({ user: { userId: 'collaborator-a', role: 'COLABORADOR' } as { userId: string; role: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/public', () => ({ getMyCollaboratorRequest: vi.fn(), getMyCollaboratorRequests: vi.fn() }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ solicitudesColaborador: [], citasColaborador: [], serviciosColaborador: [] }),
}))

const request: CollaboratorRequestDto = {
  id: 'request-1', estado: 'ENVIADA', fecha_preferida: '2030-04-05', hora_preferida: '09:30:00',
  descripcion: 'Revisar el flujo de caja del próximo trimestre.', monto_cotizado: '67.25', moneda: 'USD',
  created_at: '2030-03-30T09:00:00Z', fecha_respuesta: null, motivo_rechazo: null,
  contacto_liberado_at: null, empresa: { nombre: 'Acme Ecuador', contacto: null },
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
  })

  it('renders owned pending/history data and does not show response actions or private company data', async () => {
    renderRoute()
    expect(await screen.findAllByText('Diagnóstico financiero')).toHaveLength(2)
    expect(screen.getAllByText('Acme Ecuador')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Ver detalles' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aceptar solicitud' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rechazar solicitud' })).not.toBeInTheDocument()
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
        modalidad: 'VIRTUAL', estado: 'CONFIRMADA', enlace_reunion: 'https://meet.example/session', ubicacion: null,
      },
    })
    renderRoute('/app/solicitudes/request-1')
    expect(await screen.findByText('contacto@acme.example')).toBeInTheDocument()
    expect(screen.getAllByText('Contacto liberado').length).toBeGreaterThanOrEqual(1)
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
})
