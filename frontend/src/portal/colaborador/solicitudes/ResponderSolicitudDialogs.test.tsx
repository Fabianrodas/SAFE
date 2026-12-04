import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { acceptMyCollaboratorRequest, rejectMyCollaboratorRequest, type CollaboratorRequestDto } from '@/api/public'
import { AceptarSolicitudDialog } from './AceptarSolicitudDialog'
import { RechazarSolicitudDialog } from './RechazarSolicitudDialog'
import { mapCollaboratorRequest } from './request-mapping'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))
vi.mock('@/api/public', () => ({
  acceptMyCollaboratorRequest: vi.fn(),
  rejectMyCollaboratorRequest: vi.fn(),
}))

const dto: CollaboratorRequestDto = {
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
const solicitud = mapCollaboratorRequest(dto)

function pendiente<T>() {
  let resolver!: (value: T) => void
  const promesa = new Promise<T>((resolve) => { resolver = resolve })
  return { promesa, resolver }
}

describe('Escape en los diálogos de respuesta', () => {
  beforeEach(() => {
    vi.mocked(acceptMyCollaboratorRequest).mockReset()
    vi.mocked(rejectMyCollaboratorRequest).mockReset()
  })

  it('Aceptar: en CONFIRMAR, Escape llama a onCerrar', () => {
    const onCerrar = vi.fn()
    const onExito = vi.fn()
    render(<AceptarSolicitudDialog solicitud={solicitud} onCerrar={onCerrar} onExito={onExito} onActualizado={vi.fn()} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCerrar).toHaveBeenCalledTimes(1)
    expect(onExito).not.toHaveBeenCalled()
  })

  it('Aceptar: en EXITO, Escape llama a onExito', async () => {
    vi.mocked(acceptMyCollaboratorRequest).mockResolvedValue(dto)
    const onCerrar = vi.fn()
    const onExito = vi.fn()
    render(<AceptarSolicitudDialog solicitud={solicitud} onCerrar={onCerrar} onExito={onExito} onActualizado={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('dialog', { name: 'Solicitud aceptada' })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onExito).toHaveBeenCalledTimes(1)
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('Aceptar: mientras se envía, Escape no cierra', async () => {
    const envio = pendiente<CollaboratorRequestDto>()
    vi.mocked(acceptMyCollaboratorRequest).mockReturnValue(envio.promesa)
    const onCerrar = vi.fn()
    const onExito = vi.fn()
    render(<AceptarSolicitudDialog solicitud={solicitud} onCerrar={onCerrar} onExito={onExito} onActualizado={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('button', { name: 'Procesando…' })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCerrar).not.toHaveBeenCalled()
    expect(onExito).not.toHaveBeenCalled()
    envio.resolver(dto)
    await screen.findByRole('dialog', { name: 'Solicitud aceptada' })
  })

  it('Rechazar: mientras se envía, Escape no cierra', async () => {
    const envio = pendiente<CollaboratorRequestDto>()
    vi.mocked(rejectMyCollaboratorRequest).mockReturnValue(envio.promesa)
    const onCerrar = vi.fn()
    render(<RechazarSolicitudDialog solicitud={solicitud} onCerrar={onCerrar} onExito={vi.fn()} onActualizado={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/Motivo de rechazo/), { target: { value: 'No tengo disponibilidad esa semana.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('button', { name: 'Procesando…' })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCerrar).not.toHaveBeenCalled()
    envio.resolver(dto)
  })
})
