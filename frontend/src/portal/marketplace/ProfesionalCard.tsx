import { useId } from 'react'
import { ArrowRight, BadgeCheck, Briefcase, MapPin, MonitorSmartphone, Sparkles, Star } from 'lucide-react'
import type { ColaboradorMarketplace, EspecialidadProfesional } from '@/portal/types'
import { obtenerIniciales } from './calculo'
import { formatModalidad, formatResumenCalificacion } from './formato'
import { formatUSD } from '@/portal/financiero/formato'
import { Card } from '@/portal/components/Card'
import { cn } from '@/lib/utils'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_MARKETPLACE } from './ayudas-campos'

export type ProfesionalCardProps = {
  profesional: ColaboradorMarketplace
  especialidades: EspecialidadProfesional[]
  compacta?: boolean
  onVerPerfil: (profesionalId: string) => void
  onSolicitarContacto?: (profesional: ColaboradorMarketplace) => void
  puedeSolicitarContacto?: boolean
}

/** Tonos de marca para el avatar: estable por profesional, nunca rojo (ese color es de alertas). */
const TONOS_AVATAR = [
  'from-navy-500 to-navy-700 text-white',
  'from-emerald-brand to-emerald-deep text-white',
  'from-amber-brand to-amber-deep text-white',
  'from-navy-600 to-emerald-deep text-white',
] as const

function tonoAvatar(id: string): string {
  let suma = 0
  for (const caracter of id) suma = (suma + caracter.charCodeAt(0)) % 997
  return TONOS_AVATAR[suma % TONOS_AVATAR.length]
}

function Avatar({ profesional, tamano }: { profesional: ColaboradorMarketplace; tamano: 'md' | 'lg' }) {
  const disponible = profesional.estadoDisponibilidad === 'DISPONIBLE'
  return (
    <span aria-hidden="true" className="relative shrink-0">
      <span
        className={cn(
          'grid place-items-center rounded-2xl bg-linear-to-br font-display font-bold shadow-[var(--shadow-card)]',
          tamano === 'lg' ? 'h-14 w-14 text-[18px]' : 'h-12 w-12 text-[15px]',
          tonoAvatar(profesional.id),
        )}
      >
        {obtenerIniciales({ nombres: profesional.nombres, apellidos: profesional.apellidos })}
      </span>
      <span
        className={cn(
          'absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-card',
          disponible ? 'bg-emerald-brand' : 'bg-ink-500',
        )}
      />
    </span>
  )
}

function Calificacion({ profesional }: { profesional: ColaboradorMarketplace }) {
  const resumen = formatResumenCalificacion({
    calificacion: profesional.calificacionPromedio,
    cantidadResenas: profesional.cantidadResenas,
  })
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-brand/15 px-2 py-1 text-[12.5px] font-semibold text-ink-900">
      <Star className="size-3.5 fill-amber-brand text-amber-brand" aria-hidden="true" />
      <span className="sr-only">{resumen}</span>
      <span aria-hidden="true">
        {profesional.calificacionPromedio.toFixed(1)}
        <span className="ml-0.5 font-medium text-ink-500">({profesional.cantidadResenas})</span>
      </span>
    </span>
  )
}

export function ProfesionalCard({
  profesional,
  especialidades,
  compacta = false,
  onVerPerfil,
  onSolicitarContacto,
  puedeSolicitarContacto = false,
}: ProfesionalCardProps) {
  const tituloId = useId()
  const nombreCompleto = `${profesional.nombres} ${profesional.apellidos}`
  const especialidadPrincipal =
    especialidades.find((especialidad) => especialidad.id === profesional.especialidadPrincipalId)
      ?.nombre ?? profesional.areaEspecializacion

  if (compacta) {
    return (
      <article
        aria-labelledby={tituloId}
        className="card-lift group relative flex min-h-[120px] items-center gap-3.5 overflow-hidden rounded-2xl border border-amber-brand/35 bg-card p-4"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-linear-to-br from-amber-brand/10 via-transparent to-transparent"
        />
        <Avatar profesional={profesional} tamano="md" />
        <div className="relative min-w-0 flex-1">
          <p className="mb-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-amber-deep">
            <Sparkles className="size-3" aria-hidden="true" />
            Destacado
          </p>
          <h3 id={tituloId} className="truncate text-[15px] font-semibold text-ink-900">
            {nombreCompleto}
          </h3>
          <p className="mt-0.5 truncate text-[13px] text-ink-500">{especialidadPrincipal}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Calificacion profesional={profesional} />
            <AyudaInfo tema="Calificación" texto={AYUDA_MARKETPLACE.calificacion} className="relative z-10" />
            <span className="text-[13px] font-semibold text-ink-900">
              {formatUSD(profesional.tarifaReferencial)}
              <span className="font-medium text-ink-500">/hora</span>
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onVerPerfil(profesional.id)}
          aria-label={`Ver perfil de ${nombreCompleto}`}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-card text-navy-700 transition-colors dark:text-white after:absolute after:inset-0 after:content-[''] group-hover:border-navy-600 group-hover:bg-navy-600 group-hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </article>
    )
  }

  const visibles = especialidades.slice(0, 3)
  const restantes = especialidades.length - visibles.length

  return (
    <Card
      as="article"
      aria-labelledby={tituloId}
      className="card-lift group relative flex flex-col gap-4 overflow-hidden rounded-2xl p-5"
    >
      <div className="flex items-start gap-3.5">
        <Avatar profesional={profesional} tamano="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 id={tituloId} className="text-[16px] font-semibold leading-snug text-ink-900">
              {nombreCompleto}
            </h3>
            <span className="flex shrink-0 items-center gap-1">
              <Calificacion profesional={profesional} />
              <AyudaInfo tema="Calificación" texto={AYUDA_MARKETPLACE.calificacion} className="relative z-10" />
            </span>
          </div>
          <p className="mt-0.5 flex items-center gap-1 text-[13px] text-ink-700">
            <BadgeCheck className="size-4 shrink-0 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
            <span className="truncate">{profesional.profesion}</span>
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-ink-500">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {profesional.ciudadAtencion}, {profesional.paisAtencion}
            </span>
          </p>
        </div>
      </div>

      {visibles.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Especialidades">
          {visibles.map((especialidad) => (
            <span
              key={especialidad.id}
              className={cn(
                'rounded-full px-2.5 py-1 text-[11.5px] font-semibold',
                especialidad.id === profesional.especialidadPrincipalId
                  ? 'bg-navy-600 text-white'
                  : 'bg-navy-100 text-navy-700',
              )}
            >
              {especialidad.nombre}
            </span>
          ))}
          {restantes > 0 && (
            <span className="rounded-full border border-line px-2.5 py-1 text-[11.5px] font-semibold text-ink-500">
              +{restantes}
            </span>
          )}
        </div>
      )}

      <p className="line-clamp-2 text-[13.5px] leading-relaxed text-ink-700">
        {profesional.descripcionProfesional}
      </p>

      <dl className="grid grid-cols-2 gap-2 rounded-xl bg-surface p-3 text-[12.5px]">
        <div className="flex items-center gap-2">
          <Briefcase className="size-4 shrink-0 text-ink-500" aria-hidden="true" />
          <div>
            <dt className="sr-only">Experiencia</dt>
            <dd className="font-semibold text-ink-900">
              {profesional.aniosExperiencia == null
                ? 'Experiencia no indicada'
                : `${profesional.aniosExperiencia} años de experiencia`}
            </dd>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <MonitorSmartphone className="size-4 shrink-0 text-ink-500" aria-hidden="true" />
          <div>
            <dt className="sr-only">Modalidad</dt>
            <dd className="flex items-center gap-1 font-semibold text-ink-900">
              {formatModalidad(profesional.modalidadAtencion)}
              <AyudaInfo tema="Modalidad de atención" texto={AYUDA_MARKETPLACE.modalidad} className="relative z-10" />
            </dd>
          </div>
        </div>
      </dl>

      <div className="mt-auto flex items-end justify-between gap-3 border-t border-line pt-4">
        <p className="leading-none">
          <span className="flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">
            Desde
            <AyudaInfo tema="Tarifa referencial" texto={AYUDA_MARKETPLACE.tarifa} className="relative z-10" />
          </span>
          <span className="num mt-1 block font-display text-[22px] font-bold text-ink-900">
            {formatUSD(profesional.tarifaReferencial)}
            <span className="ml-0.5 text-[13px] font-medium text-ink-500">/hora</span>
          </span>
        </p>
        <div className="flex gap-2">
          {onSolicitarContacto && (
            <button
              type="button"
              disabled={!puedeSolicitarContacto}
              onClick={() => {
                if (puedeSolicitarContacto) onSolicitarContacto(profesional)
              }}
              className="relative z-10 min-h-11 rounded-lg border border-line bg-card px-3 text-[13px] font-semibold text-navy-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
            >
              {puedeSolicitarContacto ? 'Solicitar contacto' : 'Sin servicios activos'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onVerPerfil(profesional.id)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-navy-600 px-4 text-[13px] font-semibold text-white transition-colors after:absolute after:inset-0 after:content-[''] hover:bg-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
          >
            Ver perfil
            <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          </button>
        </div>
      </div>
      {onSolicitarContacto && !puedeSolicitarContacto && (
        <p className="text-[11.5px] text-ink-500">
          Este profesional no tiene servicios activos por el momento.
        </p>
      )}
    </Card>
  )
}
