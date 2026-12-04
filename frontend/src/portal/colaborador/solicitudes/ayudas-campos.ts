/** Ayudas (i) del modo guiado en Solicitudes y citas del colaborador. */
export const AYUDA_SOLICITUDES = {
  pendientes:
    'Empresas que ya pagaron el servicio y esperan tu respuesta. Mientras no respondas, el horario queda reservado para ellas.',
  proximasCitas: 'Citas aceptadas que todavía no ocurren, ordenadas de la más cercana a la más lejana.',
  filtros:
    'Por responder: esperan tu decisión. Aceptadas: ya respondiste que sí y la empresa puede ver tu contacto. Finalizadas: el servicio terminó. Rechazadas: dijiste que no y la empresa recibió el reembolso.',
  recorrido:
    'Recibida → la empresa pagó y envió la solicitud. Respondida → la aceptaste. Cita → se confirmó la fecha y se liberaron los contactos. Completada → marcaste el servicio como realizado.',
  monto: 'Lo que pagó la empresa por el servicio. SAFE descuenta su comisión antes de transferirte el saldo.',
  pagoVerificado: 'SAFE ya confirmó el pago de la empresa: puedes aceptar sin riesgo de no cobrar.',
  enlaceReunion:
    'Si atiendes por videollamada, pega aquí el enlace (Meet, Zoom, Teams). Debe empezar con https:// y la empresa lo verá al confirmarse la cita.',
  lugarEncuentro:
    'Escribe la dirección o referencia clara para que la empresa sepa dónde será la cita presencial.',
  motivoRechazo:
    'La empresa leerá este motivo. Sé breve y concreto, por ejemplo: "No tengo disponibilidad esa semana; puedo atender desde el 10 de diciembre."',
  completar: 'Márcalo cuando la cita ya ocurrió. Así la empresa puede dejarte una reseña.',
} as const
