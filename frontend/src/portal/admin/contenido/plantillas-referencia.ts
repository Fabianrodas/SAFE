import type { EmailTemplateRecord } from '@/portal/admin/types'

export const plantillasReferencia: EmailTemplateRecord[] = [
  {
    "id": "tpl-001",
    "name": "Bienvenida a SAFE",
    "type": "CORREO",
    "channel": "EMAIL",
    "event": "USUARIO_CREADO",
    "subject": "Bienvenido a SAFE, {{nombre}}",
    "status": "ACTIVA",
    "updated": "2026-08-01",
    "body": "Hola {{nombre}},\n\nTu cuenta de SAFE está lista. Puedes ingresar y comenzar a configurar tu perfil.\n\nEquipo SAFE"
  },
  {
    "id": "tpl-002",
    "name": "Obligación próxima",
    "type": "RECORDATORIO",
    "channel": "EMAIL",
    "event": "OBLIGACION_PROXIMA",
    "subject": "{{empresa}} tiene una obligación próxima",
    "status": "ACTIVA",
    "updated": "2026-08-07",
    "body": "Hola {{nombre}},\n\nLa obligación {{obligacion}} de {{empresa}} vence el {{fecha}}.\n\nIngresa a SAFE para revisar el detalle."
  },
  {
    "id": "tpl-003",
    "name": "Solicitud profesional aprobada",
    "type": "CORREO",
    "channel": "EMAIL",
    "event": "POSTULACION_APROBADA",
    "subject": "Tu postulación a SAFE fue aprobada",
    "status": "ACTIVA",
    "updated": "2026-07-22",
    "body": "Hola {{nombre}},\n\nTu postulación profesional fue aprobada. Ya puedes ingresar a tu perfil Colaborador."
  },
  {
    "id": "tpl-004",
    "name": "Mantenimiento programado",
    "type": "BANNER",
    "channel": "WEB",
    "event": "MANTENIMIENTO",
    "subject": "Mantenimiento programado de SAFE",
    "status": "BORRADOR",
    "updated": "2026-08-10",
    "body": "Hola {{nombre}},\n\nSAFE tendrá una ventana de mantenimiento el {{fecha}}."
  }
]
