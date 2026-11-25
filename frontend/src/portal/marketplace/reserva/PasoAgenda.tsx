import type { RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { formatFechaDisponible, formatRangoHorario } from '../formato'
import type { SlotReserva } from './tipos'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_MARKETPLACE } from '../ayudas-campos'

export function PasoAgenda({
  tituloRef,
  fechaGroupRef,
  horaGroupRef,
  descripcionRef,
  zonaHoraria,
  cargando,
  errorDisponibilidad,
  onReintentar,
  fechasDisponibles,
  fechaSeleccionada,
  onSeleccionarFecha,
  slots,
  horaSeleccionada,
  onSeleccionarHora,
  descripcion,
  onDescripcionChange,
  errorFecha,
  errorHora,
  errorDescripcion,
  errorEnvio,
}: {
  tituloRef: RefObject<HTMLHeadingElement>
  fechaGroupRef: RefObject<HTMLDivElement>
  horaGroupRef: RefObject<HTMLDivElement>
  descripcionRef: RefObject<HTMLTextAreaElement>
  zonaHoraria: string
  cargando: boolean
  errorDisponibilidad: boolean
  onReintentar: () => void
  fechasDisponibles: string[]
  fechaSeleccionada: string
  onSeleccionarFecha: (fecha: string) => void
  slots: SlotReserva[]
  horaSeleccionada: string
  onSeleccionarHora: (hora: string) => void
  descripcion: string
  onDescripcionChange: (valor: string) => void
  errorFecha: boolean
  errorHora: boolean
  errorDescripcion: boolean
  errorEnvio: string
}) {
  return (
    <section aria-labelledby="reserva-paso-agenda">
      <div className="flex items-center gap-1.5">
        <h3
          ref={tituloRef}
          id="reserva-paso-agenda"
          tabIndex={-1}
          className="text-base font-semibold text-ink-900 outline-none"
        >
          Elige fecha y hora preferidas
        </h3>
        <AyudaInfo tema="Fecha y hora preferidas" texto={AYUDA_MARKETPLACE.agenda} />
      </div>
      <p className="mt-1 text-sm text-ink-500">
        Horarios mostrados en {zonaHoraria}.
      </p>

      <div
        ref={fechaGroupRef}
        tabIndex={-1}
        className="mt-5 outline-none"
        aria-describedby={errorFecha ? 'reserva-error-fecha' : undefined}
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-700">Fecha<AyudaInfo tema="Fecha preferida" texto={AYUDA_MARKETPLACE.agenda} /></p>
        {cargando ? (
          <p role="status" className="mt-2 text-sm text-ink-500">Consultando horarios disponibles...</p>
        ) : errorDisponibilidad ? (
          <div role="alert" className="mt-2 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-destructive">
            <p>No pudimos consultar los horarios. Puedes intentarlo nuevamente.</p>
            <Button type="button" variant="outline" className="mt-3" onClick={onReintentar}>
              Reintentar horarios
            </Button>
          </div>
        ) : fechasDisponibles.length === 0 ? (
          <div className="mt-2 rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-ink-500">
            No encontramos fechas con horarios seleccionables durante los próximos 30 días.
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Fechas disponibles">
            {fechasDisponibles.map((fecha) => (
              <button
                key={fecha}
                type="button"
                aria-pressed={fecha === fechaSeleccionada}
                onClick={() => onSeleccionarFecha(fecha)}
                className={[
                  'min-h-11 rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40',
                  fecha === fechaSeleccionada
                    ? 'border-navy-600 bg-navy-600 text-white'
                    : 'border-line bg-card text-ink-700 hover:border-navy-500 hover:bg-navy-100/50',
                ].join(' ')}
              >
                {formatFechaDisponible(fecha)}
              </button>
            ))}
          </div>
        )}
        {errorFecha && (
          <p id="reserva-error-fecha" role="alert" className="mt-2 text-xs text-destructive">
            Elige una fecha para continuar.
          </p>
        )}
      </div>

      <div
        ref={horaGroupRef}
        tabIndex={-1}
        className="mt-5 outline-none"
        aria-describedby={errorHora ? 'reserva-error-hora' : undefined}
      >
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-700">Hora<AyudaInfo tema="Hora preferida" texto={AYUDA_MARKETPLACE.agenda} /></p>
        {cargando ? (
          <p role="status" className="mt-2 text-sm text-ink-500">Consultando horarios disponibles...</p>
        ) : errorDisponibilidad ? (
          <p className="mt-2 text-sm text-destructive">Reintenta la consulta de horarios para continuar.</p>
        ) : !fechaSeleccionada ? (
          <p className="mt-2 text-sm text-ink-500">Primero elige una fecha.</p>
        ) : slots.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-ink-500">
            No hay horarios disponibles para esta fecha.
          </p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Horarios disponibles">
            {slots.map((slot) => {
              const seleccionado = slot.horaInicio === horaSeleccionada && !slot.ocupado
              return (
                <button
                  key={`${fechaSeleccionada}-${slot.horaInicio}`}
                  type="button"
                  disabled={slot.ocupado}
                  aria-disabled={slot.ocupado}
                  aria-pressed={seleccionado}
                  onClick={() => onSeleccionarHora(slot.horaInicio)}
                  className={[
                    'min-h-11 rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40',
                    slot.ocupado
                      ? 'cursor-not-allowed border-line bg-surface text-ink-500/60 line-through'
                      : seleccionado
                        ? 'border-navy-600 bg-navy-600 text-white'
                        : 'border-line bg-card text-ink-700 hover:border-navy-500 hover:bg-navy-100/50',
                  ].join(' ')}
                >
                  {formatRangoHorario({ horaInicio: slot.horaInicio, horaFin: slot.horaFin })}
                  {slot.ocupado && <span className="sr-only">, ocupado</span>}
                </button>
              )
            })}
          </div>
        )}
        {errorHora && (
          <p id="reserva-error-hora" role="alert" className="mt-2 text-xs text-destructive">
            Elige una hora disponible para continuar.
          </p>
        )}
      </div>

      <div className="mt-5">
        <div className="mb-1.5 flex items-center gap-1.5">
          <label htmlFor="reserva-descripcion" className="text-xs font-semibold text-ink-700">
            Describe tu necesidad <span className="font-normal text-ink-500">(obligatorio)</span>
          </label>
          <AyudaInfo tema="Describe tu necesidad" texto={AYUDA_MARKETPLACE.necesidad} />
        </div>
        <Textarea
          ref={descripcionRef}
          id="reserva-descripcion"
          value={descripcion}
          required
          maxLength={500}
          rows={4}
          onChange={(event) => onDescripcionChange(event.target.value)}
          aria-invalid={errorDescripcion}
          aria-describedby={
            errorDescripcion
              ? 'reserva-descripcion-ayuda reserva-error-descripcion'
              : 'reserva-descripcion-ayuda'
          }
          className={errorDescripcion ? 'border-destructive focus-visible:border-destructive' : undefined}
          placeholder="Cuéntale al profesional qué necesitas resolver y qué resultado esperas."
        />
        <div className="mt-1 flex items-start justify-between gap-3">
          <p id="reserva-descripcion-ayuda" className="text-[11px] text-ink-500">
            No incluyas contraseñas, datos bancarios ni información sensible.
          </p>
          <span className="num shrink-0 text-[11px] text-ink-500">{descripcion.length}/500</span>
        </div>
        {errorDescripcion && (
          <p id="reserva-error-descripcion" role="alert" className="mt-2 text-xs text-destructive">
            Describe brevemente tu necesidad para continuar.
          </p>
        )}
        {errorEnvio && (
          <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-destructive">
            {errorEnvio}
          </p>
        )}
      </div>
    </section>
  )
}
