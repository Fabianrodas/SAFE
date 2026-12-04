import { describe, expect, it } from 'vitest'
import type { CollaboratorRequestDto } from '@/api/public'
import { mapCollaboratorRequest } from './request-mapping'

const request: CollaboratorRequestDto = {
  id: 'request-1',
  estado: 'ENVIADA',
  fecha_preferida: '2030-04-05',
  hora_preferida: '09:30:00',
  descripcion: 'Revisar flujo de caja.',
  monto_cotizado: '67.25',
  moneda: 'USD',
  created_at: '2030-03-30T09:00:00Z',
  fecha_respuesta: null,
  respuesta_expira_at: null,
  motivo_rechazo: null,
  motivo_cancelacion: null,
  contacto_liberado_at: null,
  conflicto_horario: false,
  empresa: { nombre: 'Acme', contacto: null },
  servicio: {
    id: 'service-1', nombre: 'Diagnóstico', descripcion: 'Revisión inicial.',
    duracion_estimada_minutos: 60, modalidad: 'VIRTUAL',
  },
  cita: null,
}

describe('mapCollaboratorRequest', () => {
  it('maps the safe server projection without inventing company contact', () => {
    expect(mapCollaboratorRequest(request)).toEqual({
      id: 'request-1', estado: 'ENVIADA', fechaPreferida: '2030-04-05', horaPreferida: '09:30',
      descripcion: 'Revisar flujo de caja.', montoCotizado: '67.25', createdAt: '2030-03-30T09:00:00Z',
      fechaRespuesta: null, respuestaExpiraAt: null, motivoRechazo: null, motivoCancelacion: null,
      contactoLiberadoAt: null, conflictoHorario: false,
      empresa: { nombre: 'Acme', contacto: null },
      servicio: {
        id: 'service-1', nombre: 'Diagnóstico', descripcion: 'Revisión inicial.',
        duracion_estimada_minutos: 60, modalidad: 'VIRTUAL',
      },
      cita: null,
    })
  })

  it('retains an explicitly released contact and handles a time already in HH:mm format', () => {
    const released = mapCollaboratorRequest({
      ...request,
      estado: 'CONTACTO_LIBERADO',
      hora_preferida: '09:30',
      contacto_liberado_at: '2030-04-01T12:00:00Z',
      empresa: { nombre: 'Acme', contacto: { correo: 'contacto@acme.example', telefono: null } },
      cita: {
        id: 'appointment-1', fecha_inicio: '2030-04-05T09:30:00Z', fecha_fin: '2030-04-05T10:30:00Z',
        zona_horaria: 'America/Guayaquil',
        modalidad: 'VIRTUAL', estado: 'CONFIRMADA', enlace_reunion: 'https://meet.example/session', ubicacion: null,
        reprogramacion_pendiente: null,
      },
    })
    expect(released.horaPreferida).toBe('09:30')
    expect(released.empresa.contacto?.correo).toBe('contacto@acme.example')
    expect(released.cita?.enlaceReunion).toBe('https://meet.example/session')
  })

  it('maps the persisted slot-conflict signal', () => {
    expect(mapCollaboratorRequest({ ...request, conflicto_horario: true }).conflictoHorario).toBe(true)
  })
})
