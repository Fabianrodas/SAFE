import type { RefObject } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { ResumenSolicitud, type ResumenSolicitudProps } from './ResumenSolicitud'

export function ReservaExito({
  tituloRef,
  resumen,
}: {
  tituloRef: RefObject<HTMLHeadingElement>
  resumen: ResumenSolicitudProps
}) {
  const gratuita = resumen.servicio.tarifaReferencial === 0

  return (
    <section role="status" aria-live="polite" aria-labelledby="reserva-exito-titulo">
      <div className="mb-5 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-deep" aria-hidden="true" />
        <h3
          ref={tituloRef}
          id="reserva-exito-titulo"
          tabIndex={-1}
          className="mt-3 text-lg font-semibold text-ink-900 outline-none"
        >
          Solicitud enviada al profesional
        </h3>
        <span className="mt-2 inline-flex rounded-full bg-emerald-soft px-3 py-1 text-xs font-semibold text-emerald-deep">
          {gratuita ? 'SOLICITUD GRATUITA · ENVIADA' : 'PAGO CONFIRMADO · SOLICITUD ENVIADA'}
        </span>
        <p className="mt-3 text-sm leading-6 text-ink-500">
          {gratuita
            ? 'La solicitud se envió sin costo. La fecha y hora siguen siendo preferidas; el profesional debe confirmarlas para que exista una cita.'
            : 'El pago quedó confirmado y la solicitud se envió. La fecha y hora siguen siendo preferidas; todavía no constituyen una cita confirmada.'}
        </p>
      </div>

      <ResumenSolicitud {...resumen} />
    </section>
  )
}
