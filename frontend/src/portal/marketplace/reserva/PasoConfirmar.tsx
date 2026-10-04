import type { RefObject } from 'react'
import { ResumenSolicitud, type ResumenSolicitudProps } from './ResumenSolicitud'

export function PasoConfirmar({
  tituloRef,
  resumen,
  errorEnvio,
}: {
  tituloRef: RefObject<HTMLHeadingElement>
  resumen: ResumenSolicitudProps
  errorEnvio: string
}) {
  return (
    <section aria-labelledby="reserva-paso-confirmar">
      <h3
        ref={tituloRef}
        id="reserva-paso-confirmar"
        tabIndex={-1}
        className="text-base font-semibold text-ink-900 outline-none"
      >
        Confirma tu solicitud
      </h3>
      <p className="mb-4 mt-1 text-sm text-ink-500">Revisa la información antes de enviarla.</p>
      <ResumenSolicitud {...resumen} />
      {errorEnvio && (
        <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-destructive">
          {errorEnvio}
        </p>
      )}
    </section>
  )
}
