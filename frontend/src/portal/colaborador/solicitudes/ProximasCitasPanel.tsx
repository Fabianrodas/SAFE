import { CalendarDays, Link as LinkIcon, MapPin, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatModalidadEtiqueta } from '@/portal/colaborador/formato'
import type { CollaboratorRequest } from './request-mapping'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SOLICITUDES } from './ayudas-campos'

function fechaCita(iso: string, zonaHoraria: string): { dia: string; mes: string } {
  const partes = new Intl.DateTimeFormat('es-EC', {
    timeZone: zonaHoraria,
    day: '2-digit',
    month: 'short',
  }).formatToParts(new Date(iso))

  return {
    dia: partes.find((parte) => parte.type === 'day')?.value ?? '—',
    mes: partes.find((parte) => parte.type === 'month')?.value.replace('.', '') ?? '',
  }
}

function rangoHorario(inicio: string, fin: string, zonaHoraria: string): string {
  const formato = new Intl.DateTimeFormat('es-EC', {
    timeZone: zonaHoraria,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  return `${formato.format(new Date(inicio))} – ${formato.format(new Date(fin))}`
}

function etiquetaEstado(estado: NonNullable<CollaboratorRequest['cita']>['estado']): string {
  return estado === 'CONFIRMADA' ? 'Confirmada' : 'Programada'
}

function esEnlaceSeguro(enlace: string): boolean {
  try {
    const url = new URL(enlace)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function ProximasCitasPanel({ solicitudes }: { solicitudes: CollaboratorRequest[] }) {
  const [ahora] = useState(() => Date.now())
  const proximasCitas = solicitudes
    .flatMap((solicitud) => solicitud.cita ? [{ solicitud, cita: solicitud.cita }] : [])
    .filter(({ cita }) =>
      (cita.estado === 'CONFIRMADA' || cita.estado === 'PROGRAMADA') &&
      Date.parse(cita.fechaInicio) >= ahora,
    )
    .sort((a, b) => Date.parse(a.cita.fechaInicio) - Date.parse(b.cita.fechaInicio))
    .slice(0, 3)

  return (
    <section aria-labelledby="proximas-citas-titulo" className="flex h-full flex-col rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <CalendarDays aria-hidden="true" className="h-5 w-5 text-ink-500" />
          <h2 id="proximas-citas-titulo" className="text-[18px] font-semibold text-ink-900">
            Próximas citas
          </h2>
          <AyudaInfo tema="Próximas citas" texto={AYUDA_SOLICITUDES.proximasCitas} />
        </div>
        <span
          aria-label={`${proximasCitas.length} citas próximas`}
          className="num rounded-full bg-surface px-2.5 py-1 text-[12px] font-bold text-ink-700"
        >
          {proximasCitas.length}
        </span>
      </div>

      {proximasCitas.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center">
          <p className="text-[13.5px] font-semibold text-ink-900">No tienes citas próximas.</p>
          <p className="mt-0.5 text-[12.5px] text-ink-500">Al aceptar una solicitud, la cita aparece aquí.</p>
        </div>
      ) : (
        <ol className="mt-4 divide-y divide-line/70">
          {proximasCitas.map(({ cita, solicitud }) => {
            const fecha = fechaCita(cita.fechaInicio, cita.zonaHoraria)
            const enlaceReunion = cita.enlaceReunion && esEnlaceSeguro(cita.enlaceReunion) ? cita.enlaceReunion : null

            return (
              <li key={cita.id} className="py-4 first:pt-0 last:pb-0">
                <article className="flex gap-3.5">
                  <time
                    dateTime={cita.fechaInicio}
                    className="flex w-12 shrink-0 flex-col items-center overflow-hidden rounded-xl border border-line bg-card text-center"
                  >
                    <span className="w-full bg-navy-600 py-0.5 text-[10.5px] font-bold uppercase text-white">{fecha.mes}</span>
                    <span className="num py-1 font-display text-[19px] font-bold leading-none text-ink-900">{fecha.dia}</span>
                  </time>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="num text-[13px] font-semibold text-ink-900">
                        {rangoHorario(cita.fechaInicio, cita.fechaFin, cita.zonaHoraria)} · {cita.zonaHoraria}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${
                          cita.estado === 'CONFIRMADA'
                            ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand'
                            : 'bg-amber-brand/15 text-amber-deep dark:text-amber-brand'
                        }`}
                      >
                        {etiquetaEstado(cita.estado)}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-[13.5px] font-semibold text-ink-900">{solicitud.empresa.nombre}</p>
                    <p className="mt-0.5 text-[12.5px] text-ink-700">
                      {solicitud.servicio.nombre ?? 'Servicio no encontrado'} · {formatModalidadEtiqueta(cita.modalidad)}
                    </p>
                    {cita.ubicacion && (
                      <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-ink-700">
                        <MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {cita.ubicacion}
                      </p>
                    )}
                    {enlaceReunion && (
                      <a
                        href={enlaceReunion}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 -ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-semibold text-navy-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
                      >
                        <LinkIcon aria-hidden="true" className="h-4 w-4" />
                        Abrir enlace de reunión
                        <span className="sr-only"> (se abre en una nueva pestaña)</span>
                      </a>
                    )}
                  </div>
                </article>
              </li>
            )
          })}
        </ol>
      )}
      <div className="mt-auto pt-4">
        <Link
          to="/app/perfil/editar?seccion=disponibilidad"
          className="flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line text-[13px] font-semibold text-ink-700 transition-colors hover:bg-surface"
        >
          <Settings2 className="size-4" aria-hidden="true" />
          Ajustar disponibilidad
        </Link>
      </div>
    </section>
  )
}
