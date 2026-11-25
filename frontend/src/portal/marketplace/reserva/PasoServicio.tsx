import type { RefObject } from 'react'
import type { ServicioProfesional } from '@/portal/types'
import { formatMetaServicio } from '../formato'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_MARKETPLACE } from '../ayudas-campos'

export function PasoServicio({
  tituloRef,
  servicios,
  servicioId,
  onSeleccionar,
}: {
  tituloRef: RefObject<HTMLHeadingElement>
  servicios: ServicioProfesional[]
  servicioId: string
  onSeleccionar: (id: string) => void
}) {
  return (
    <section aria-labelledby="reserva-paso-servicio">
      <div className="flex items-center gap-1.5">
        <h3
          ref={tituloRef}
          id="reserva-paso-servicio"
          tabIndex={-1}
          className="text-base font-semibold text-ink-900 outline-none"
        >
          Elige el servicio que necesitas
        </h3>
        <AyudaInfo tema="Elegir un servicio" texto={AYUDA_MARKETPLACE.servicio} />
      </div>
      <p className="mt-1 text-sm text-ink-500">La tarifa es referencial y no se cobra en este flujo.</p>

      {servicios.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-ink-500">
          Este profesional no tiene servicios disponibles por el momento.
        </div>
      ) : (
        <div className="mt-4 space-y-3" role="group" aria-label="Servicios disponibles">
          {servicios.map((servicio) => {
            const seleccionado = servicio.id === servicioId
            return (
              <button
                key={servicio.id}
                type="button"
                aria-pressed={seleccionado}
                onClick={() => onSeleccionar(servicio.id)}
                className={[
                  'min-h-11 w-full rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40',
                  seleccionado
                    ? 'border-navy-500 bg-navy-100/60'
                    : 'border-line/70 bg-card hover:border-navy-500/50 hover:bg-surface/60',
                ].join(' ')}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink-900">{servicio.nombre}</span>
                    <span className="mt-1 block text-xs leading-5 text-ink-500">{servicio.descripcion}</span>
                  </span>
                  <span
                    className={[
                      'mt-0.5 h-4 w-4 shrink-0 rounded-full border-2',
                      seleccionado ? 'border-navy-600 bg-navy-600 ring-2 ring-white' : 'border-line bg-white',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                </span>
                <span className="mt-3 block text-xs font-medium text-ink-700">
                  {formatMetaServicio(servicio)}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
