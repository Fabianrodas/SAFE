import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CollaboratorRequest } from './request-mapping'
import { HistorialSolicitudes } from './HistorialSolicitudes'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

const requests: CollaboratorRequest[] = [
  {
    id: 'canceled', estado: 'CANCELADA', fechaPreferida: '2030-04-05', horaPreferida: '09:30',
    descripcion: '', montoCotizado: '0', createdAt: '2030-03-30T09:00:00Z', fechaRespuesta: null,
    respuestaExpiraAt: null, motivoRechazo: null, motivoCancelacion: 'Cambio de planes',
    contactoLiberadoAt: null, conflictoHorario: false,
    empresa: { nombre: 'Empresa cancelada', contacto: null },
    servicio: { id: 'service-1', nombre: 'Diagnóstico', descripcion: null, duracion_estimada_minutos: 60, modalidad: 'VIRTUAL' },
    cita: null,
  },
  {
    id: 'expired', estado: 'CADUCADA', fechaPreferida: '2030-04-06', horaPreferida: '10:00',
    descripcion: '', montoCotizado: '0', createdAt: '2030-03-31T09:00:00Z', fechaRespuesta: null,
    respuestaExpiraAt: '2030-04-02T09:00:00Z', motivoRechazo: null, motivoCancelacion: null,
    contactoLiberadoAt: null, conflictoHorario: false,
    empresa: { nombre: 'Empresa vencida', contacto: null },
    servicio: { id: 'service-2', nombre: 'Asesoría', descripcion: null, duracion_estimada_minutos: 60, modalidad: 'VIRTUAL' },
    cita: null,
  },
]

describe('HistorialSolicitudes', () => {
  it('includes canceled and expired requests in All and provides a closed-request filter', () => {
    render(<HistorialSolicitudes solicitudes={requests} onVerDetalle={() => undefined} />)

    expect(screen.getAllByText('Empresa cancelada')).toHaveLength(2)
    expect(screen.getAllByText('Empresa vencida')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Canceladas o vencidas/ }))
    expect(screen.getAllByText('Cancelada')).toHaveLength(2)
    expect(screen.getAllByText('Venció el plazo')).toHaveLength(2)
  })
})
