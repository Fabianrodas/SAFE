import type { ReactNode } from 'react'
import {
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  Circle,
  Eye,
  ExternalLink,
  Globe,
  Lock,
  MapPin,
  MessageSquareQuote,
  MonitorSmartphone,
  PencilLine,
  Sparkles,
  Star,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { CompanyIdentity } from '@/portal/components/CompanyIdentity'
import { Card } from '@/portal/components/Card'
import { ProgressRing } from '@/portal/viz'
import { formatUSD } from '@/portal/financiero/formato'
import { formatZonaHoraria, pasosCompletitud } from './formato-perfil'
import { especialidadProfesionalPorId } from '@/portal/marketplace/catalogo'
import { agruparDisponibilidadPorDia, calcularCalificacionPromedio, inicialesDeNombre } from '@/portal/colaborador/calculo'
import { formatDuracion, formatModalidad } from '@/portal/marketplace/formato'
import { formatEstadoDisponibilidad, formatModalidadEtiqueta } from '@/portal/colaborador/formato'
import { ICONO_SERVICIO } from '@/portal/colaborador/iconos-servicio'
import { formatFecha } from '@/portal/obligaciones/formato'
import { mapOwnCollaboratorProfile, mapOwnSchedule } from './profile-mapping'
import { useOwnCollaboratorProfile } from './use-own-collaborator-profile'
import { OwnCollaboratorProfileState } from './OwnCollaboratorProfileState'
import { useOwnCollaboratorServices } from './use-own-collaborator-services'
import { mapOwnService } from './service-mapping'
import { esUrlDocumentoPermitida } from '@/portal/marketplace/documentos'
import { useOwnCollaboratorReviews } from './use-own-collaborator-reviews'

/** Fila etiqueta–valor compacta para los bloques laterales. */
function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="shrink-0 text-[13px] text-ink-500">{label}</dt>
      <dd className="min-w-0 break-words text-right text-[13.5px] font-semibold text-ink-900">{children}</dd>
    </div>
  )
}

function TituloSeccion({ id, icono: Icono, children, accion }: { id: string; icono: LucideIcon; children: ReactNode; accion?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={id} className="flex items-center gap-2 text-[17px] font-semibold text-ink-900">
        <Icono className="size-4.5 text-ink-500" aria-hidden="true" />
        {children}
      </h2>
      {accion}
    </div>
  )
}

const DIA_CORTO: Record<number, string> = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb', 7: 'Dom' }

export function PerfilColaboradorScreen() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const ownProfile = useOwnCollaboratorProfile()
  const ownServices = useOwnCollaboratorServices(true, 1, true)
  const ownReviews = useOwnCollaboratorReviews(ownProfile.profile?.id ?? null)
  if (
    ownProfile.isLoading || ownProfile.error || !ownProfile.profile ||
    ownServices.isLoading || ownServices.error || ownReviews.isLoading || ownReviews.error
  ) {
    return (
      <OwnCollaboratorProfileState
        loading={ownProfile.isLoading || ownServices.isLoading || ownReviews.isLoading}
        error={ownProfile.error ?? ownServices.error ?? ownReviews.error ?? (ownProfile.profile ? null : 'No encontramos tu perfil profesional.')}
        onRetry={() => { ownProfile.reload(); ownServices.reload(); ownReviews.reload() }}
        sinPerfil={ownProfile.sinPerfil}
        titulo="Mi perfil profesional"
      />
    )
  }

  const colaboradorPerfil = mapOwnCollaboratorProfile(ownProfile.profile)
  const serviciosPropios = ownServices.services.map(mapOwnService)
  const iconosServicio = Object.fromEntries(ownServices.services.map((item) => [item.id, item.icon_key]))
  const horariosPropios = ownProfile.profile.horarios_disponibilidad.map(mapOwnSchedule)

  const especialidadPrincipal = colaboradorPerfil.especialidades.find((item) => item.esPrincipal)
  const resenas = ownReviews.reviews
  const { promedio, cantidad } = calcularCalificacionPromedio(resenas)

  const otrasEspecialidades = colaboradorPerfil.especialidades
    .filter((relacion) => !relacion.esPrincipal)
    .map((relacion) => relacion.nombre ?? especialidadProfesionalPorId(relacion.especialidadId)?.nombre)
    .filter((nombre): nombre is string => Boolean(nombre))
    .join(', ')

  const nombreArchivoCv = colaboradorPerfil.cvUrl ? colaboradorPerfil.cvUrl.split('/').pop() : null
  const nombreArchivoCredencial = colaboradorPerfil.archivoCredencialUrl
    ? colaboradorPerfil.archivoCredencialUrl.split('/').pop()
    : null

  // PROD-18: solo se enlaza un destino permitido; nunca un `javascript:` guardado.
  const enlaceArchivo = (url: string, texto: string) => !esUrlDocumentoPermitida(url) ? texto : (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 items-center gap-2 rounded-md font-semibold text-navy-600 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 focus-visible:ring-offset-2"
    >
      {texto}
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
    </a>
  )

  const serviciosActivos = serviciosPropios.filter((servicio) => servicio.activo)
  const disponibilidad = agruparDisponibilidadPorDia(horariosPropios)
  const diasConHorario = disponibilidad.filter((d) => d.bloques.length > 0).length
  const resenasRecientes = resenas
    .filter((r) => r.estado === 'PUBLICADA')
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .slice(0, 3)
  const disponible = colaboradorPerfil.estadoDisponibilidad === 'DISPONIBLE'
  const nombreCompleto = `${colaboradorPerfil.nombres} ${colaboradorPerfil.apellidos}`
  const experiencia = colaboradorPerfil.aniosExperiencia === null
    ? 'No indicada'
    : `${colaboradorPerfil.aniosExperiencia} ${colaboradorPerfil.aniosExperiencia === 1 ? 'año' : 'años'}`

  const pasos = pasosCompletitud({
    tieneFoto: Boolean(colaboradorPerfil.fotoPerfilUrl),
    descripcion: colaboradorPerfil.descripcionProfesional ?? '',
    serviciosActivos: serviciosActivos.length,
    diasConHorario,
    tieneEspecialidadPrincipal: Boolean(especialidadPrincipal),
    tieneCv: Boolean(colaboradorPerfil.cvUrl || colaboradorPerfil.cvPresente),
    tieneCredencial: Boolean(colaboradorPerfil.archivoCredencialUrl || colaboradorPerfil.credencialPresente),
    tieneExperiencia: colaboradorPerfil.aniosExperiencia !== null,
  })
  const hechos = pasos.filter((p) => p.hecho).length
  const fraccion = hechos / pasos.length
  const faltantes = pasos.filter((p) => !p.hecho)

  const datosClave: { label: string; valor: string; icono: LucideIcon }[] = [
    { label: 'Experiencia', valor: experiencia, icono: Briefcase },
    { label: 'Modalidad', valor: formatModalidadEtiqueta(colaboradorPerfil.modalidadAtencion), icono: MonitorSmartphone },
    { label: 'Atiendes en', valor: `${colaboradorPerfil.ciudadAtencion}, ${colaboradorPerfil.paisAtencion}`, icono: MapPin },
    { label: 'Zona horaria', valor: formatZonaHoraria(colaboradorPerfil.zonaHoraria), icono: Globe },
    { label: 'Trabajo actual', valor: colaboradorPerfil.trabajoActual ?? 'Independiente', icono: Building2 },
    { label: 'Otras especialidades', valor: otrasEspecialidades || 'Ninguna', icono: Sparkles },
  ]

  return (
    <section className="flex min-w-0 flex-col gap-5">
      <header className="hero-gradient relative overflow-hidden rounded-2xl px-5 py-6 text-white shadow-[var(--shadow-card)] sm:px-7">
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-emerald-brand/25 blur-3xl" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 size-64 rounded-full bg-navy-500/40 blur-3xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:gap-8">
          <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-start">
            <span className="relative shrink-0 self-start">
              {colaboradorPerfil.fotoPerfilUrl ? (
                <img
                  src={colaboradorPerfil.fotoPerfilUrl}
                  alt={`Foto de perfil de ${nombreCompleto}`}
                  className="size-20 rounded-2xl bg-white/10 object-cover ring-2 ring-white/25"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid size-20 place-items-center rounded-2xl bg-linear-to-br from-emerald-brand to-emerald-deep font-display text-[26px] font-bold text-white ring-2 ring-white/25"
                >
                  {inicialesDeNombre(nombreCompleto)}
                </span>
              )}
              <span
                aria-hidden="true"
                className={`absolute -bottom-1 -right-1 size-4.5 rounded-full border-[3px] border-navy-700 ${disponible ? 'bg-emerald-brand' : 'bg-ink-500'}`}
              />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-[26px] font-bold leading-tight text-white sm:text-[28px]">{nombreCompleto}</h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    disponible ? 'bg-emerald-brand/20 text-white' : 'bg-white/10 text-white/80'
                  }`}
                >
                  <span aria-hidden="true" className={`size-1.5 rounded-full ${disponible ? 'bg-emerald-brand' : 'bg-white/60'}`} />
                  {formatEstadoDisponibilidad(colaboradorPerfil.estadoDisponibilidad)}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[14px] font-medium text-white/85">
                <BadgeCheck className="size-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span className="min-w-0"><span>{colaboradorPerfil.profesion}</span> · <span>{colaboradorPerfil.areaEspecializacion}</span></span>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span
                  role="img"
                  aria-label={promedio === null ? 'Sin reseñas todavía' : `Calificación ${promedio.toFixed(1)} de 5, ${cantidad} reseñas`}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-brand/20 px-2.5 py-1 text-[12.5px] font-semibold text-white"
                >
                  <Star className="size-3.5 fill-amber-brand text-amber-brand" aria-hidden="true" />
                  <span aria-hidden="true">{promedio === null ? 'Sin reseñas todavía' : `${promedio.toFixed(1)} (${cantidad} reseñas)`}</span>
                </span>
                {especialidadPrincipal && (
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-navy-700">
                    {especialidadPrincipal.nombre} · Principal
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm lg:w-64 lg:shrink-0">
            <p className="leading-none">
              <span className="text-[11.5px] font-semibold uppercase tracking-wide text-white/70">Tarifa referencial</span>
              <span className="num mt-1.5 block font-display text-[30px] font-bold text-white">
                {formatUSD(colaboradorPerfil.tarifaReferencial)}
                <span className="ml-0.5 text-[14px] font-medium text-white/70">/hora</span>
              </span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => navigate('/app/perfil/vista-previa')}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-white/30 text-[13px] font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Eye className="size-4" aria-hidden="true" />
                Vista previa
              </button>
              <button
                type="button"
                onClick={() => navigate('/app/perfil/editar')}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-white text-[13px] font-semibold text-navy-700 transition-colors hover:bg-navy-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <PencilLine className="size-4" aria-hidden="true" />
                Editar perfil
              </button>
            </div>
          </div>
        </div>
      </header>

      <Card as="section" className="overflow-hidden p-0" aria-label="Datos clave">
        <dl className="grid grid-cols-2 gap-px bg-line md:grid-cols-3">
          {datosClave.map(({ label, valor, icono: Icono }) => (
            <div key={label} className="flex min-w-0 items-start gap-2.5 bg-card p-3.5 sm:p-4">
              <span aria-hidden="true" className="hidden size-8 shrink-0 place-items-center rounded-lg bg-navy-500/10 text-navy-600 sm:grid dark:text-navy-100">
                <Icono className="size-4" />
              </span>
              <div className="min-w-0">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">{label}</dt>
                <dd className="mt-0.5 break-words text-[14px] font-semibold text-ink-900">{valor}</dd>
              </div>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-8 [&>*:last-child]:flex-1">
          <Card as="section" padding="lg" aria-labelledby="perfil-descripcion">
            <TituloSeccion id="perfil-descripcion" icono={UserRound}>Sobre ti</TituloSeccion>
            <p className="mt-3 max-w-3xl whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink-700">
              {colaboradorPerfil.descripcionProfesional}
            </p>
          </Card>

          <Card as="section" padding="lg" aria-labelledby="perfil-servicios">
            <TituloSeccion
              id="perfil-servicios"
              icono={Briefcase}
              accion={<span className="text-[12.5px] text-ink-500">{serviciosActivos.length} {serviciosActivos.length === 1 ? 'activo' : 'activos'}</span>}
            >
              Servicios ofrecidos
            </TituloSeccion>
            {serviciosActivos.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-line p-5 text-center text-[14px] text-ink-500">
                Aún no tienes servicios activos. Agrégalos desde Editar perfil.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-line">
                {serviciosActivos.map((servicio) => {
                  const IconoServicio = ICONO_SERVICIO[iconosServicio[servicio.id] ?? 'accounting']
                  return (
                    <li key={servicio.id} className="flex min-w-0 items-start gap-3.5 py-3.5 last:pb-0">
                      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-navy-500/10 text-navy-600 dark:text-navy-100">
                        <IconoServicio className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="break-words text-[15px] font-semibold text-ink-900">{servicio.nombre}</h3>
                        {servicio.descripcion && (
                          <p className="mt-0.5 break-words text-[13px] leading-relaxed text-ink-700">{servicio.descripcion}</p>
                        )}
                        <p className="mt-1.5 flex flex-wrap gap-1.5 text-[12px] font-semibold text-ink-700">
                          <span className="rounded-full bg-surface px-2 py-0.5">{formatDuracion(servicio.duracionEstimadaMinutos)}</span>
                          <span className="rounded-full bg-surface px-2 py-0.5">{formatModalidad(servicio.modalidad)}</span>
                        </p>
                      </div>
                      <p className="num shrink-0 font-display text-[19px] font-bold text-ink-900">{formatUSD(servicio.tarifaReferencial)}</p>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card as="section" padding="lg" aria-labelledby="perfil-privado">
            <TituloSeccion id="perfil-privado" icono={Lock}>Documentos y cuenta</TituloSeccion>
            <p className="mt-0.5 text-[12.5px] text-ink-500">Solo tú y SAFE ven estos datos.</p>
            <dl className="mt-2 grid grid-cols-1 gap-x-8 sm:grid-cols-2 [&>div]:border-b [&>div]:border-line">
              <Dato label="Licencia">{colaboradorPerfil.numeroLicencia ?? 'No especificada'}</Dato>
              <Dato label="Entidad emisora">{colaboradorPerfil.entidadEmisora ?? 'No especificada'}</Dato>
              <Dato label="Credencial">
                {colaboradorPerfil.archivoCredencialUrl
                  ? enlaceArchivo(colaboradorPerfil.archivoCredencialUrl, nombreArchivoCredencial ?? 'Ver credencial')
                  : colaboradorPerfil.credencialPresente ? 'Cargada · acceso privado' : 'No cargada'}
              </Dato>
              <Dato label="Hoja de vida">
                {colaboradorPerfil.cvUrl
                  ? enlaceArchivo(colaboradorPerfil.cvUrl, nombreArchivoCv ?? 'Ver hoja de vida')
                  : colaboradorPerfil.cvPresente ? 'Cargada (privada)' : 'No cargada'}
              </Dato>
              <Dato label="Hoja de vida pública">{colaboradorPerfil.cvVisible ? 'Sí' : 'No'}</Dato>
              <Dato label="Correo">{user?.correo ?? '—'}</Dato>
              <Dato label="Teléfono">{user?.telefono ?? '—'}</Dato>
            </dl>
          </Card>
        </div>

        <aside className="order-first flex min-w-0 flex-col gap-5 lg:order-none lg:col-span-4 [&>*:last-child]:flex-1" aria-label="Estado y datos del perfil">
          <Card as="section" padding="lg" aria-labelledby="perfil-completitud">
            <TituloSeccion id="perfil-completitud" icono={Check}>Perfil completo</TituloSeccion>
            <div className="mt-3 flex items-center gap-4">
              <ProgressRing
                valor={fraccion}
                etiqueta={`${Math.round(fraccion * 100)} %`}
                tamano="sm"
                tono={fraccion === 1 ? 'VERDE' : fraccion >= 0.6 ? 'neutro' : 'AMARILLO'}
              />
              <p className="text-[13px] leading-snug text-ink-700">
                {faltantes.length === 0
                  ? 'Tu perfil tiene todo lo que buscan las empresas.'
                  : `Te ${faltantes.length === 1 ? 'falta 1 paso' : `faltan ${faltantes.length} pasos`} para que las empresas confíen más en tu perfil.`}
              </p>
            </div>
            {faltantes.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1">
                {faltantes.slice(0, 4).map((paso) => (
                  <li key={paso.id}>
                    <Link
                      to={paso.enlace}
                      className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-[13px] font-semibold text-ink-900 hover:bg-surface"
                    >
                      <Circle className="size-3.5 shrink-0 text-amber-brand" aria-hidden="true" />
                      <span className="flex-1">{paso.etiqueta}</span>
                      <span className="text-[12px] font-semibold text-navy-700 dark:text-navy-100">Agregar</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card as="section" padding="lg" aria-labelledby="perfil-horario">
            <TituloSeccion
              id="perfil-horario"
              icono={CalendarDays}
              accion={
                <Link
                  to="/app/perfil/editar?seccion=disponibilidad"
                  className="inline-flex min-h-9 items-center rounded-lg px-2 text-[13px] font-semibold text-navy-700 hover:bg-surface dark:text-navy-100"
                >
                  Ajustar
                </Link>
              }
            >
              Horario de atención
            </TituloSeccion>
            <p className="mt-0.5 text-[12.5px] text-ink-500">Hora de {formatZonaHoraria(colaboradorPerfil.zonaHoraria)}</p>
            <dl className="mt-3 flex flex-col gap-1">
              {disponibilidad.map((dia) => (
                <div key={dia.diaSemana} className="flex items-center gap-3 py-1">
                  <dt className={`w-10 shrink-0 text-[13px] font-semibold ${dia.bloques.length > 0 ? 'text-ink-900' : 'text-ink-500'}`}>
                    {DIA_CORTO[dia.diaSemana]}
                  </dt>
                  <dd className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                    {dia.bloques.length === 0 ? (
                      <span className="text-[12.5px] text-ink-500">No atiendes</span>
                    ) : (
                      dia.bloques.map((bloque, indice) => (
                        <span key={indice} className="num rounded-md bg-emerald-brand/12 px-2 py-0.5 text-[12.5px] font-semibold text-emerald-deep dark:text-emerald-brand">
                          {bloque.horaInicio}–{bloque.horaFin}
                        </span>
                      ))
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>

        </aside>
      </div>

      <Card as="section" padding="lg" aria-labelledby="perfil-resenas">
            <TituloSeccion
              id="perfil-resenas"
              icono={MessageSquareQuote}
              accion={
                <Link
                  to="/app/perfil/resenas"
                  className="inline-flex min-h-9 items-center rounded-lg px-2 text-[13px] font-semibold text-navy-700 hover:bg-surface dark:text-navy-100"
                >
                  Ver todas
                </Link>
              }
            >
              Reseñas recientes
            </TituloSeccion>
            {resenasRecientes.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-line p-5 text-center text-[14px] text-ink-500">
                Aún no tienes reseñas publicadas.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                {resenasRecientes.map((resena) => (
                  <article key={resena.id} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface/50 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <CompanyIdentity nombre={resena.autorEmpresa} size="sm" />
                    </div>
                    <span role="img" className="mt-2.5 flex" aria-label={`${resena.calificacion} de 5 estrellas`}>
                      {Array.from({ length: 5 }, (_, indice) => (
                        <Star
                          key={indice}
                          aria-hidden="true"
                          className={`size-4 ${indice < resena.calificacion ? 'fill-amber-brand text-amber-brand' : 'text-line'}`}
                        />
                      ))}
                    </span>
                    <p className="mt-2 flex-1 break-words text-[13.5px] leading-relaxed text-ink-700">{resena.comentario}</p>
                    <p className="mt-2 text-[12px] text-ink-500">{formatFecha(resena.fecha)}</p>
                  </article>
                ))}
              </div>
            )}
          </Card>
    </section>
  )
}
