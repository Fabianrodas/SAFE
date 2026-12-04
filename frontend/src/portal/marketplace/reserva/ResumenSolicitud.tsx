import { Briefcase, Building2, Calendar, Clock } from 'lucide-react'
import { formatUSD } from '@/portal/financiero/formato'
import type { ColaboradorMarketplace, ServicioProfesional } from '@/portal/types'
import { nombreCompleto } from '../calculo'
import { formatDuracion, formatFechaDisponible, formatModalidad, formatRangoHorario } from '../formato'

export type ResumenSolicitudProps = {
  empresaNombre: string
  colaborador: ColaboradorMarketplace
  servicio: ServicioProfesional
  fecha: string
  horaInicio: string
  horaFin: string
  descripcion: string
  zonaHoraria?: string
  fechaEnvio?: string
}

export function ResumenSolicitud({
  empresaNombre,
  colaborador,
  servicio,
  fecha,
  horaInicio,
  horaFin,
  descripcion,
  zonaHoraria = colaborador.zonaHoraria,
  fechaEnvio,
}: ResumenSolicitudProps) {
  const enviadoEl = fechaEnvio
    ? new Intl.DateTimeFormat('es-EC', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: zonaHoraria,
      }).format(new Date(fechaEnvio))
    : null

  return (
    <div className="space-y-4">
      <dl className="divide-y divide-line/70 overflow-hidden rounded-xl border border-line/70 bg-surface/50">
        <div className="flex gap-3 px-4 py-3">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" aria-hidden="true" />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Empresa</dt>
            <dd className="mt-0.5 text-sm font-medium text-ink-900">{empresaNombre}</dd>
          </div>
        </div>
        <div className="flex gap-3 px-4 py-3">
          <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" aria-hidden="true" />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Profesional y servicio</dt>
            <dd className="mt-0.5 text-sm font-medium text-ink-900">{nombreCompleto(colaborador)}</dd>
            <dd className="text-xs text-ink-500">{servicio.nombre}</dd>
          </div>
        </div>
        <div className="flex gap-3 px-4 py-3">
          <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" aria-hidden="true" />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Fecha preferida</dt>
            <dd className="mt-0.5 text-sm font-medium text-ink-900">{formatFechaDisponible(fecha)}</dd>
          </div>
        </div>
        <div className="flex gap-3 px-4 py-3">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" aria-hidden="true" />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Horario preferido</dt>
            <dd className="mt-0.5 text-sm font-medium text-ink-900">
              {formatRangoHorario({ horaInicio, horaFin })} · {zonaHoraria}
            </dd>
            <dd className="text-xs text-ink-500">
              {formatDuracion(servicio.duracionEstimadaMinutos)} · {formatModalidad(servicio.modalidad)}
            </dd>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-sm text-ink-500">Tarifa referencial</dt>
          <dd className="num text-sm font-semibold text-ink-900">
            {formatUSD(servicio.tarifaReferencial)}
          </dd>
        </div>
        {enviadoEl && (
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <dt className="text-sm text-ink-500">Solicitud enviada</dt>
            <dd className="text-right text-sm font-medium text-ink-900">{enviadoEl} · {zonaHoraria}</dd>
          </div>
        )}
      </dl>

      <div className="rounded-xl border border-line/70 bg-card px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Tu necesidad</p>
        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-ink-700">{descripcion}</p>
      </div>

      <p className="text-xs leading-5 text-ink-500">
        Esta es una solicitud de contacto. La fecha y hora son preferidas y todavía no constituyen una cita confirmada.
      </p>
    </div>
  )
}
