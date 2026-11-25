import type { RefObject } from 'react'
import { ResumenSolicitud, type ResumenSolicitudProps } from './ResumenSolicitud'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_MARKETPLACE } from '../ayudas-campos'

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
      <div className="flex items-center gap-1.5">
        <h3
          ref={tituloRef}
          id="reserva-paso-confirmar"
          tabIndex={-1}
          className="text-base font-semibold text-ink-900 outline-none"
        >
          Confirma tu solicitud
        </h3>
        <AyudaInfo tema="Confirmar solicitud" texto={AYUDA_MARKETPLACE.confirmar} />
      </div>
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
