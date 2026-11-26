import { type RefObject } from 'react'
import {
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarDays,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  MapPin,
  MonitorSmartphone,
  ShieldCheck,
  Star,
  type LucideIcon,
} from 'lucide-react'
import type {
  ColaboradorMarketplace,
  EspecialidadProfesional,
  HorarioDisponibilidad,
  ResenaColaborador,
  ServicioProfesional,
} from '@/portal/types'
import { formatEstadoDisponibilidad } from '@/portal/colaborador/formato'
import { formatUSD } from '@/portal/financiero/formato'
import { especialidadesDeColaborador } from './catalogo'
import {
  formatDuracion,
  formatModalidad,
  formatRangoHorario,
  formatResumenCalificacion,
} from './formato'
import { obtenerIniciales } from './calculo'
import { esUrlDocumentoPermitida } from './documentos'
import { ResenasProfesionalPanel } from './ResenasProfesionalPanel'
import { Card } from '@/portal/components/Card'

const DIAS_SEMANA: { dia: 1 | 2 | 3 | 4 | 5 | 6 | 7; label: string }[] = [
  { dia: 1, label: 'Lunes' },
  { dia: 2, label: 'Martes' },
  { dia: 3, label: 'Miércoles' },
  { dia: 4, label: 'Jueves' },
  { dia: 5, label: 'Viernes' },
  { dia: 6, label: 'Sábado' },
  { dia: 7, label: 'Domingo' },
]

/** "AMBAS" se lee como "Virtual y presencial"; el resto usa la etiqueta del marketplace. */
function modalidadLegible(modalidad: Parameters<typeof formatModalidad>[0]): string {
  return modalidad === 'AMBAS' ? 'Virtual y presencial' : formatModalidad(modalidad)
}

/** "America/Guayaquil" → "Guayaquil (GMT-5)". */
function zonaLegible(zona: string): string {
  const ciudad = zona.split('/').pop()?.replace(/_/g, ' ') ?? zona
  try {
    const desfase = new Intl.DateTimeFormat('es-EC', { timeZone: zona, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value
    return desfase ? `${ciudad} (${desfase})` : ciudad
  } catch {
    return zona
  }
}

function nombreDocumento(url: string, fallback: string): string {
  if (url.startsWith('blob:')) return fallback
  const ruta = url.split(/[?#]/)[0]
  const nombre = ruta.split('/').pop()
  return nombre || fallback
}
export function PerfilProfesionalContenido({
  profesional,
  servicios,
  horarios,
  resenas,
  especialidadesPublicas,
  modo,
  onSolicitarContacto,
  tituloRef,
}: {
  profesional: ColaboradorMarketplace
  servicios: ServicioProfesional[]
  horarios: HorarioDisponibilidad[]
  resenas: ResenaColaborador[]
  especialidadesPublicas?: EspecialidadProfesional[]
  modo: 'marketplace' | 'vista-previa'
  onSolicitarContacto?: () => void
  tituloRef?: RefObject<HTMLHeadingElement>
}) {
  const especialidades = especialidadesPublicas ?? especialidadesDeColaborador(profesional)
  const puedeSolicitarContacto = modo === 'marketplace' && servicios.length > 0
  const nombreCompleto = `${profesional.nombres} ${profesional.apellidos}`
  const sinResenas = profesional.cantidadResenas === 0
  const resumenCalificacion = sinResenas
    ? 'Sin reseñas aún'
    : formatResumenCalificacion({
        calificacion: profesional.calificacionPromedio,
        cantidadResenas: profesional.cantidadResenas,
      })

  // Semana completa: así se ve de un vistazo qué días no atiende.
  const horariosSemana = DIAS_SEMANA.map(({ dia, label }) => ({
    dia,
    label,
    franjas: horarios.filter((horario) => horario.diaSemana === dia),
  }))

  const diasConAtencion = new Set(horarios.map((horario) => horario.diaSemana)).size
  const modalidadesHorario = new Set(horarios.map((horario) => horario.modalidad))
  const modalidadUnica = modalidadesHorario.size === 1 ? [...modalidadesHorario][0] : null
  const disponible = profesional.estadoDisponibilidad === 'DISPONIBLE'

  const datosClave: { label: string; valor: string; icono: LucideIcon }[] = [
    {
      label: 'Experiencia',
      valor: profesional.aniosExperiencia == null ? 'No indicada' : `${profesional.aniosExperiencia} años`,
      icono: Briefcase,
    },
    { label: 'Modalidad', valor: modalidadLegible(profesional.modalidadAtencion), icono: MonitorSmartphone },
    { label: 'Atiende en', valor: `${profesional.ciudadAtencion}, ${profesional.paisAtencion}`, icono: MapPin },
    { label: 'Zona horaria', valor: zonaLegible(profesional.zonaHoraria), icono: Globe },
    { label: 'Trabajo actual', valor: profesional.trabajoActual ?? 'Independiente', icono: Building2 },
    { label: 'Calificación', valor: resumenCalificacion, icono: Star },
  ]

  const cvEnlazable =
    profesional.cvVisible &&
    Boolean(profesional.cvUrl) &&
    esUrlDocumentoPermitida(profesional.cvUrl)
  return (
    <>
      <header className="hero-gradient relative overflow-hidden rounded-2xl px-5 py-6 text-white shadow-[var(--shadow-card)] sm:px-7">
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-emerald-brand/25 blur-3xl" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 size-64 rounded-full bg-navy-500/40 blur-3xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:gap-8">
          <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-start">
            <span className="relative shrink-0 self-start">
              {profesional.fotoPerfilUrl ? (
                <img
                  src={profesional.fotoPerfilUrl}
                  alt={`Foto de ${nombreCompleto}`}
                  className="size-20 rounded-2xl bg-white/10 object-cover ring-2 ring-white/25"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid size-20 place-items-center rounded-2xl bg-linear-to-br from-emerald-brand to-emerald-deep font-display text-[26px] font-bold text-white ring-2 ring-white/25"
                >
                  {obtenerIniciales({ nombres: profesional.nombres, apellidos: profesional.apellidos })}
                </span>
              )}
              <span
                aria-hidden="true"
                className={`absolute -bottom-1 -right-1 size-4.5 rounded-full border-[3px] border-navy-700 ${disponible ? 'bg-emerald-brand' : 'bg-ink-500'}`}
              />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  ref={tituloRef}
                  tabIndex={-1}
                  className="text-[26px] font-bold leading-tight text-white outline-none sm:text-[28px]"
                >
                  {nombreCompleto}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    disponible ? 'bg-emerald-brand/20 text-white' : 'bg-white/10 text-white/80'
                  }`}
                >
                  <span aria-hidden="true" className={`size-1.5 rounded-full ${disponible ? 'bg-emerald-brand' : 'bg-white/60'}`} />
                  {formatEstadoDisponibilidad(profesional.estadoDisponibilidad)}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[14px] font-medium text-white/85">
                <BadgeCheck className="size-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span className="min-w-0">
                  {profesional.profesion} · {profesional.areaEspecializacion}
                </span>
              </p>

              <p className="mt-2.5 max-w-[70ch] text-[14px] leading-relaxed text-white/80">
                {profesional.descripcionProfesional}
              </p>

              <div
                role="group"
                className="mt-3.5 flex flex-wrap items-center gap-1.5"
                aria-label="Especialidades y calificación"
              >
                <span
                  role="img"
                  className="mr-1 inline-flex items-center gap-1 rounded-full bg-amber-brand/20 px-2.5 py-1 text-[12.5px] font-semibold text-white"
                  aria-label={
                    sinResenas
                      ? 'Sin reseñas aún'
                      : `Calificación ${profesional.calificacionPromedio.toFixed(1)} de 5, ${
                          profesional.cantidadResenas
                        } ${profesional.cantidadResenas === 1 ? 'reseña' : 'reseñas'}`
                  }
                >
                  <Star className="size-3.5 fill-amber-brand text-amber-brand" aria-hidden="true" />
                  <span aria-hidden="true">{resumenCalificacion}</span>
                </span>
                {especialidades.map((especialidad) => {
                  const esPrincipal = especialidad.id === profesional.especialidadPrincipalId
                  return (
                    <span
                      key={especialidad.id}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        esPrincipal ? 'bg-white text-navy-700' : 'border border-white/20 bg-white/10 text-white'
                      }`}
                    >
                      {especialidad.nombre}
                      {esPrincipal ? ' · Principal' : ''}
                    </span>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm lg:w-64 lg:shrink-0">
            <p className="leading-none">
              <span className="text-[11.5px] font-semibold uppercase tracking-wide text-white/70">Tarifa referencial</span>
              <span className="num mt-1.5 block font-display text-[30px] font-bold text-white">
                {formatUSD(profesional.tarifaReferencial)}
                <span className="ml-0.5 text-[14px] font-medium text-white/70">/hora</span>
              </span>
            </p>
            {modo === 'vista-previa' && (
              <span
                aria-hidden="true"
                className="grid min-h-11 w-full place-items-center rounded-lg border border-dashed border-white/40 px-4.5 text-[14px] font-semibold text-white/80"
              >
                Solicitar contacto
              </span>
            )}
            {modo === 'marketplace' && (
              <button
                type="button"
                disabled={!puedeSolicitarContacto}
                onClick={onSolicitarContacto}
                className="min-h-11 w-full rounded-lg bg-white px-4.5 text-[14px] font-semibold text-navy-700 transition-colors hover:bg-navy-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {puedeSolicitarContacto ? 'Solicitar contacto' : 'Sin servicios disponibles'}
              </button>
            )}
            <p className="flex items-start gap-1.5 text-[12px] leading-snug text-white/75">
              <ShieldCheck className="mt-px size-3.5 shrink-0 text-emerald-brand" aria-hidden="true" />
              {modo === 'vista-previa'
                ? 'Con este botón te contactan las empresas, por el flujo seguro de SAFE.'
                : 'Su contacto se comparte solo mediante el flujo seguro de SAFE.'}
            </p>
          </div>
        </div>
      </header>

      <Card as="section" className="overflow-hidden p-0" aria-labelledby="informacion-publica-titulo">
        <h2 id="informacion-publica-titulo" className="sr-only">
          Información profesional
        </h2>
        <dl className="grid grid-cols-2 gap-px bg-line md:grid-cols-3">
          {datosClave.map(({ label, valor, icono: Icono }) => (
            <div
              key={label}
              className="flex min-w-0 items-start gap-2.5 bg-card p-3.5 sm:p-4"
            >
              <span aria-hidden="true" className="hidden size-8 shrink-0 place-items-center rounded-lg bg-navy-500/10 text-navy-600 sm:grid dark:text-navy-100">
                <Icono className="size-4" />
              </span>
              <div className="min-w-0">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">{label}</dt>
                <dd className="mt-0.5 text-[14px] font-semibold break-words text-ink-900">{valor}</dd>
              </div>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
        <Card as="section" className="flex flex-col sm:p-5 lg:col-span-7" aria-labelledby="servicios-publicos-titulo">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="servicios-publicos-titulo" className="text-[18px] font-semibold text-ink-900">
              Servicios
            </h2>
            {servicios.length > 0 && (
              <span className="text-[12.5px] text-ink-500">
                {servicios.length} {servicios.length === 1 ? 'disponible' : 'disponibles'}
              </span>
            )}
          </div>
          {servicios.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-line p-4 text-[13px] text-ink-500">
              Este profesional no tiene servicios activos por ahora.
            </p>
          ) : (
            <ul className="mt-3 flex flex-1 flex-col divide-y divide-line">
              {servicios.map((servicio) => (
                <li key={servicio.id} className="flex min-w-0 items-start gap-4 py-4 first:pt-1 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-[15px] font-semibold text-ink-900">{servicio.nombre}</h3>
                    {servicio.descripcion && (
                      <p className="mt-1 break-words text-[13px] leading-relaxed text-ink-700">{servicio.descripcion}</p>
                    )}
                    <p className="mt-2 flex flex-wrap gap-1.5 text-[12px] font-semibold text-ink-700">
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5">
                        <Clock className="size-3.5 text-ink-500" aria-hidden="true" />
                        {formatDuracion(servicio.duracionEstimadaMinutos)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5">
                        <MonitorSmartphone className="size-3.5 text-ink-500" aria-hidden="true" />
                        {formatModalidad(servicio.modalidad)}
                      </span>
                    </p>
                  </div>
                  <p className="num shrink-0 font-display text-[20px] font-bold text-ink-900">
                    {formatUSD(servicio.tarifaReferencial)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <aside className="flex min-w-0 flex-col gap-4 lg:col-span-5" aria-label="Disponibilidad y documentos públicos">
          <Card as="section" className="flex-1 sm:p-5" aria-labelledby="horarios-publicos-titulo">
            <h2 id="horarios-publicos-titulo" className="flex items-center gap-2 text-[18px] font-semibold text-ink-900">
              <CalendarDays className="h-5 w-5 text-navy-600 dark:text-navy-100" aria-hidden="true" />
              Horarios de disponibilidad
            </h2>
            <p className="mt-1 text-[12.5px] text-ink-500">
              {diasConAtencion} {diasConAtencion === 1 ? 'día' : 'días'} a la semana
              {modalidadUnica ? ` · ${modalidadLegible(modalidadUnica)}` : ''} · Hora de {zonaLegible(profesional.zonaHoraria)}
            </p>
            {horarios.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-line p-4 text-[13px] text-ink-500">
                Este profesional no tiene horarios activos por ahora.
              </p>
            ) : (
              <dl className="mt-3 flex flex-col gap-1.5">
                {horariosSemana.map((grupo) => (
                  <div key={grupo.dia} className="flex items-center gap-3">
                    <dt
                      className={`w-20 shrink-0 text-[13px] font-medium ${grupo.franjas.length > 0 ? 'text-ink-900' : 'text-ink-500'}`}
                    >
                      {grupo.label}
                    </dt>
                    <dd className="m-0 flex min-w-0 flex-1 flex-wrap gap-1.5">
                      {grupo.franjas.length === 0 ? (
                        <span className="text-[12.5px] text-ink-500">No atiende</span>
                      ) : (
                        grupo.franjas.map((franja) => (
                          <span
                            key={franja.id}
                            className="num rounded-md bg-emerald-brand/12 px-2 py-1 text-[12.5px] font-semibold text-emerald-deep dark:text-emerald-brand"
                          >
                            {formatRangoHorario({ horaInicio: franja.horaInicio, horaFin: franja.horaFin })}
                            {modalidadUnica ? '' : ` · ${formatModalidad(franja.modalidad)}`}
                          </span>
                        ))
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>

          <Card as="section" className="sm:p-5" aria-labelledby="documentos-publicos-titulo">
            <h2 id="documentos-publicos-titulo" className="sr-only">
              Documentos públicos
            </h2>
            <article className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-navy-500/10 text-navy-600 dark:text-navy-100">
                <FileText className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[14px] font-semibold text-ink-900">Hoja de vida (CV)</h3>
                <p className="mt-0.5 text-[13px] text-ink-500">
                  {cvEnlazable
                    ? 'Publicada para empresas'
                    : profesional.cvVisible
                      ? 'Marcada como pública · enlace no disponible en esta vista'
                      : 'No publicada'}
                </p>
              </div>
              {cvEnlazable && profesional.cvUrl && (
                <a
                  href={profesional.cvUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 max-w-[45%] shrink-0 items-center gap-2 rounded-lg px-2 text-[13px] font-semibold text-navy-700 hover:bg-navy-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-white"
                >
                  <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span className="truncate">{nombreDocumento(profesional.cvUrl, 'Ver hoja de vida')}</span>
                  <span className="sr-only"> (se abre en una nueva pestaña)</span>
                </a>
              )}
            </article>
          </Card>
        </aside>
      </div>

      <ResenasProfesionalPanel resenas={resenas} profesionalId={modo === 'marketplace' ? profesional.id : undefined} />
    </>
  )
}
