import { useEffect, useMemo, useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth, type AuthUser } from '@/auth/AuthContext'
import {
  type CollaboratorProfileDto,
  type CollaboratorProfilePatch,
} from '@/api/public'
import { inicialesDeNombre, validarDisponibilidad, validarEspecialidades } from '@/portal/colaborador/calculo'
import { EspecialidadesEditor } from '@/portal/colaborador/perfil/EspecialidadesEditor'
import { ServiciosEditor } from '@/portal/colaborador/perfil/ServiciosEditor'
import { DisponibilidadEditor } from '@/portal/colaborador/perfil/DisponibilidadEditor'
import type { EspecialidadColaboradorRelacion, HorarioDisponibilidad } from '@/portal/types'
import { mapOwnCollaboratorProfile, mapOwnSchedule } from './profile-mapping'
import { useOwnCollaboratorProfile } from './use-own-collaborator-profile'
import { OwnCollaboratorProfileState } from './OwnCollaboratorProfileState'
import {
  MAX_ARCHIVO_BYTES,
  MAX_FOTO_BYTES,
  construirActualizacionPerfil,
  construirFormulario,
  especialidadesIguales,
  formulariosIguales,
  horariosIguales,
  nombreArchivoDesdeUrl,
  validarInformacionPersonal,
  validarInformacionProfesional,
  type ActualizarCampo,
  type FormularioPerfil,
} from './editar/formulario'
import { DisponibilidadSolicitudesSeccion } from './editar/DisponibilidadSolicitudesSeccion'
import { FotoPerfilSeccion } from './editar/FotoPerfilSeccion'
import { InformacionPersonalSeccion } from './editar/InformacionPersonalSeccion'
import { InformacionProfesionalSeccion } from './editar/InformacionProfesionalSeccion'
import { CvSeccion } from './editar/CvSeccion'
import { CredencialesSeccion } from './editar/CredencialesSeccion'
import { BarraGuardado } from './editar/BarraGuardado'
import { Migas } from '@/portal/components/Migas'
import { Briefcase, CalendarDays, Camera, FileText, Package, Power, Sparkles, UserRound } from 'lucide-react'
import { IndiceEdicion, type SeccionIndice } from './editar/IndiceEdicion'

export function EditarPerfilScreen() {
  const ownProfile = useOwnCollaboratorProfile()
  if (ownProfile.isLoading || ownProfile.error || !ownProfile.profile) {
    return (
      <OwnCollaboratorProfileState
        loading={ownProfile.isLoading}
        error={ownProfile.error ?? (ownProfile.profile ? null : 'No encontramos tu perfil profesional.')}
        onRetry={ownProfile.reload}
        sinPerfil={ownProfile.sinPerfil}
        titulo="Editar perfil profesional"
      />
    )
  }
  return (
    <EditarPerfilForm
      key={ownProfile.profile.id}
      profile={ownProfile.profile}
      onSave={ownProfile.save}
    />
  )
}

function EditarPerfilForm({
  profile,
  onSave,
}: {
  profile: CollaboratorProfileDto
  onSave: (patch: CollaboratorProfilePatch) => Promise<CollaboratorProfileDto>
}) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user } = useAuth()
  const colaboradorPerfil = mapOwnCollaboratorProfile(profile)
  const authenticatedUser: AuthUser | null = user
    ? {
        ...user,
        nombres: profile.nombres,
        apellidos: profile.apellidos,
        correo: profile.correo,
        telefono: profile.telefono ?? '',
        pais: profile.pais ?? '',
        ciudad: profile.ciudad ?? '',
        iniciales: inicialesDeNombre(`${profile.nombres} ${profile.apellidos}`),
      }
    : null

  const [formularioInicial] = useState<FormularioPerfil>(() =>
    construirFormulario(authenticatedUser, colaboradorPerfil),
  )
  const [formulario, setFormulario] = useState<FormularioPerfil>(() =>
    construirFormulario(authenticatedUser, colaboradorPerfil),
  )
  const [errores, setErrores] = useState<Record<string, string>>({})

  // Tarea 6: especialidades. Vive en su propio estado (fuera de `FormularioPerfil`) y se integra al guardado
  // general vía `handleGuardar` — ver comentario ahí.
  const [especialidadesIniciales] = useState<EspecialidadColaboradorRelacion[]>(() => colaboradorPerfil.especialidades)
  const [especialidades, setEspecialidades] = useState<EspecialidadColaboradorRelacion[]>(
    () => colaboradorPerfil.especialidades,
  )

  // Tarea 8: disponibilidad. Mismo patrón de estado propio + integración a `handleGuardar` que
  // especialidades. `disponibilidadValida` es la compuerta booleana que reporta `DisponibilidadEditor` vía
  // `onValidityChange` — a diferencia de especialidades, la validez depende de `formulario.modalidadAtencion`
  // además del propio arreglo, así que no puede derivarse con una función pura desde aquí.
  const horariosPropios = profile.horarios_disponibilidad.map(mapOwnSchedule)
  const [horariosIniciales] = useState<HorarioDisponibilidad[]>(() => horariosPropios)
  const [horarios, setHorarios] = useState<HorarioDisponibilidad[]>(() => horariosPropios)
  const [, setDisponibilidadValida] = useState(true)
  const disponibilidadHeadingRef = useRef<HTMLHeadingElement>(null)

  // Encabezados de cada sección "bloqueante" del guardado (Tarea 9, hallazgo de feedback de guardado).
  // `handleGuardar` usa estos refs para hacer scroll + foco a la primera sección que impide guardar, mismo
  // patrón que el deep-link `?seccion=disponibilidad` de más abajo.
  const informacionPersonalHeadingRef = useRef<HTMLHeadingElement>(null)
  const informacionProfesionalHeadingRef = useRef<HTMLHeadingElement>(null)
  const especialidadesHeadingRef = useRef<HTMLHeadingElement>(null)
  const credencialesHeadingRef = useRef<HTMLHeadingElement>(null)

  // Nombres de las secciones que están bloqueando el guardado en el intento más reciente (vacío si no hubo
  // intento bloqueado, o si el guardado tuvo éxito). Alimenta el banner de resumen junto al footer sticky.
  const [seccionesBloqueando, setSeccionesBloqueando] = useState<string[]>([])
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const [errorFoto, setErrorFoto] = useState<string | undefined>(undefined)
  const [errorCv, setErrorCv] = useState<string | undefined>(undefined)
  const [errorCredencial, setErrorCredencial] = useState<string | undefined>(undefined)

  const [nombreArchivoCredencial, setNombreArchivoCredencial] = useState<string | undefined>(() =>
    colaboradorPerfil.archivoCredencialUrl
      ? nombreArchivoDesdeUrl(colaboradorPerfil.archivoCredencialUrl, 'credencial.pdf')
      : undefined,
  )

  const hayCambiosSinGuardar = useMemo(
    () =>
      !formulariosIguales(formulario, formularioInicial) ||
      !especialidadesIguales(especialidades, especialidadesIniciales) ||
      !horariosIguales(horarios, horariosIniciales),
    [formulario, formularioInicial, especialidades, especialidadesIniciales, horarios, horariosIniciales],
  )

  // Tarea 8: soporte de deep-link con foco (Sección 11.2/13.8). El botón "Administrar disponibilidad" del
  // Dashboard navega aquí con `?seccion=disponibilidad` — al montar (o si cambia el query param), hace
  // scroll + foco sobre el `<h2>` de la sección Disponibilidad, mismo patrón de `ref` +
  // `requestAnimationFrame` que `PerfilProfesionalScreen.tsx` usa para su título.
  useEffect(() => {
    if (searchParams.get('seccion') !== 'disponibilidad') return
    const frame = window.requestAnimationFrame(() => {
      disponibilidadHeadingRef.current?.scrollIntoView({ behavior: 'smooth' })
      disponibilidadHeadingRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [searchParams])

  if (!user) return null

  const actualizar: ActualizarCampo = (clave, valor) => {
    setFormulario((f) => ({ ...f, [clave]: valor }))
  }

  const handleCancelar = () => {
    if (hayCambiosSinGuardar) {
      const confirmado = window.confirm('Tienes cambios sin guardar. ¿Deseas salir sin guardarlos?')
      if (!confirmado) return
    }
    navigate('/app/perfil')
  }

  const handleFotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_FOTO_BYTES) {
      setErrorFoto('La imagen no puede superar los 5 MB.')
      return
    }
    setErrorFoto(undefined)
    actualizar('fotoPerfilUrl', URL.createObjectURL(file))
  }

  const handleCvChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_ARCHIVO_BYTES) {
      setErrorCv('El archivo no puede superar los 10 MB.')
      return
    }
    setErrorCv(undefined)
    actualizar('cvUrl', URL.createObjectURL(file))
  }

  const handleCredencialChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_ARCHIVO_BYTES) {
      setErrorCredencial('El archivo no puede superar los 10 MB.')
      return
    }
    setErrorCredencial(undefined)
    setNombreArchivoCredencial(file.name)
    actualizar('archivoCredencialUrl', URL.createObjectURL(file))
  }

  const handleQuitarCredencial = () => {
    setErrorCredencial(undefined)
    setNombreArchivoCredencial(undefined)
    actualizar('archivoCredencialUrl', undefined)
  }

  const handleGuardar = async () => {
    const erroresPersonales = validarInformacionPersonal(formulario)
    const erroresProfesionales = validarInformacionProfesional(formulario)
    const todosLosErrores: Record<string, string> = { ...erroresPersonales, ...erroresProfesionales }
    const especialidadesModificadas = !especialidadesIguales(especialidades, especialidadesIniciales)
    const errorEspecialidades = especialidadesModificadas ? validarEspecialidades(especialidades) : null
    const patch = construirActualizacionPerfil(formulario, formularioInicial)
    const horariosModificados = !horariosIguales(horarios, horariosIniciales)
    const disponibilidadModificada =
      horariosModificados || 'modalidad_atencion' in patch || 'zona_horaria' in patch
    const errorDisponibilidad = disponibilidadModificada
      ? validarDisponibilidad(horarios, formulario.modalidadAtencion)
      : null
    if (errorDisponibilidad) todosLosErrores.disponibilidad = errorDisponibilidad
    const credencialesModificadas = 'numero_licencia' in patch || 'entidad_emisora' in patch
    if (credencialesModificadas) {
      const licencia = formulario.numeroLicencia?.trim() || ''
      const emisora = formulario.entidadEmisora?.trim() || ''
      if (Boolean(licencia) !== Boolean(emisora)) {
        todosLosErrores.numeroLicencia = 'Completa el número de licencia y la entidad emisora, o deja ambos vacíos.'
      }
      if (licencia.length > 100) todosLosErrores.numeroLicencia = 'El número no puede superar 100 caracteres.'
      if (emisora.length > 180) todosLosErrores.entidadEmisora = 'La entidad no puede superar 180 caracteres.'
    }

    setErrores(todosLosErrores)

    // Resumen de guardado bloqueado (hallazgo de la revisión final): además de las compuertas booleanas de
    // arriba, se arma la lista de nombres de sección bloqueante (en el mismo orden en que aparecen en la
    // página) para mostrarla en un banner junto al footer sticky, y se hace scroll + foco al encabezado de
    // la primera sección bloqueante — igual que el deep-link `?seccion=disponibilidad` de más abajo.
    const bloqueos: { nombre: string; ref: RefObject<HTMLHeadingElement> }[] = []
    if (Object.keys(erroresPersonales).length > 0) {
      bloqueos.push({ nombre: 'Información personal', ref: informacionPersonalHeadingRef })
    }
    if (Object.keys(erroresProfesionales).length > 0) {
      bloqueos.push({ nombre: 'Información profesional', ref: informacionProfesionalHeadingRef })
    }
    if (errorEspecialidades) bloqueos.push({ nombre: 'Especialidades', ref: especialidadesHeadingRef })
    if (errorDisponibilidad) bloqueos.push({ nombre: 'Disponibilidad', ref: disponibilidadHeadingRef })
    if (todosLosErrores.numeroLicencia || todosLosErrores.entidadEmisora) {
      bloqueos.push({ nombre: 'Credenciales', ref: credencialesHeadingRef })
    }
    if (bloqueos.length > 0) {
      setSeccionesBloqueando(bloqueos.map((b) => b.nombre))
      const primeraRef = bloqueos[0].ref
      window.requestAnimationFrame(() => {
        primeraRef.current?.scrollIntoView({ behavior: 'smooth' })
        primeraRef.current?.focus()
      })
      return
    }

    setSeccionesBloqueando([])
    setErrorGuardado(null)
    setGuardando(true)
    if (especialidadesModificadas) {
      patch.especialidades = especialidades.map((item) => ({
        especialidad_id: item.especialidadId, es_principal: item.esPrincipal, anios_experiencia: item.aniosExperiencia,
      }))
    }
    if (horariosModificados) {
      const idsIniciales = new Set(horariosIniciales.map((horario) => horario.id))
      patch.horarios_disponibilidad = horarios.map((horario) => ({
        ...(idsIniciales.has(horario.id) ? { id: horario.id } : {}),
        dia_semana: horario.diaSemana,
        hora_inicio: horario.horaInicio,
        hora_fin: horario.horaFin,
        modalidad: horario.modalidad,
      }))
    }
    if (
      horariosModificados ||
      'modalidad_atencion' in patch ||
      'zona_horaria' in patch
    ) {
      patch.disponibilidad_version = profile.disponibilidad_version
    }
    if (Object.keys(patch).length === 0) {
      navigate('/app/perfil')
      return
    }
    try {
      await onSave(patch)
      navigate('/app/perfil')
    } catch (cause) {
      setErrorGuardado(
        cause instanceof Error ? cause.message : 'No se pudo guardar tu perfil. Intenta nuevamente.',
      )
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="flex flex-col gap-4.5 pb-4">
      <div>
        <Migas etiqueta="Perfil" actual="Editar perfil" onVolver={handleCancelar} />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Editar perfil profesional</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">Lo que cambies aquí es lo que verán las empresas en el Marketplace.</p>
      </div>

      {hayCambiosSinGuardar && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl border border-amber-brand/40 bg-amber-brand/10 px-3.5 py-2.5 text-[13px] font-semibold text-ink-900"
        >
          <span aria-hidden="true" className="size-2 rounded-full bg-amber-brand" />
          Tienes cambios sin guardar.
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
        <IndiceEdicion secciones={SECCIONES_EDICION} />

        <div className="flex min-w-0 flex-col gap-4.5">
          <div id="ed-estado" className="scroll-mt-24">
            <DisponibilidadSolicitudesSeccion
              estado={formulario.estadoDisponibilidad}
              onToggle={() =>
                actualizar(
                  'estadoDisponibilidad',
                  formulario.estadoDisponibilidad === 'DISPONIBLE' ? 'NO_DISPONIBLE' : 'DISPONIBLE',
                )
              }
            />
          </div>

          <div id="ed-foto" className="scroll-mt-24">
            <FotoPerfilSeccion
              fotoPerfilUrl={formulario.fotoPerfilUrl}
              iniciales={inicialesDeNombre(`${formulario.nombres} ${formulario.apellidos}`)}
              error={errorFoto}
              onChange={handleFotoChange}
            />
          </div>

          <div id="ed-personal" className="scroll-mt-24">
            <InformacionPersonalSeccion
              formulario={formulario}
              errores={errores}
              actualizar={actualizar}
              headingRef={informacionPersonalHeadingRef}
            />
          </div>

          <div id="ed-profesional" className="scroll-mt-24">
            <InformacionProfesionalSeccion
              formulario={formulario}
              errores={errores}
              actualizar={actualizar}
              headingRef={informacionProfesionalHeadingRef}
            />
          </div>

          <div id="ed-especialidades" className="scroll-mt-24">
            <EspecialidadesEditor
              catalogo={profile.catalogo_especialidades}
              mostrarValidacion={!especialidadesIguales(especialidades, especialidadesIniciales)}
              value={especialidades}
              onChange={setEspecialidades}
              headingRef={especialidadesHeadingRef}
            />
          </div>

          <div id="ed-servicios" className="scroll-mt-24">
            <ServiciosEditor />
          </div>

          <div id="ed-documentos" className="flex scroll-mt-24 flex-col gap-4.5">
            <CvSeccion error={errorCv} onChange={handleCvChange} />
            <CredencialesSeccion
              formulario={formulario}
              errores={errores}
              actualizar={actualizar}
              headingRef={credencialesHeadingRef}
              credencialPresente={colaboradorPerfil.credencialPresente}
              nombreArchivo={nombreArchivoCredencial}
              error={errorCredencial}
              onArchivoChange={handleCredencialChange}
              onQuitarArchivo={handleQuitarCredencial}
            />
          </div>

          <div id="ed-disponibilidad" className="scroll-mt-24">
            <DisponibilidadEditor
              value={horarios}
              onChange={setHorarios}
              modalidadAtencion={formulario.modalidadAtencion}
              colaboradorId={colaboradorPerfil.id}
              onValidityChange={setDisponibilidadValida}
              headingRef={disponibilidadHeadingRef}
            />
          </div>

          <BarraGuardado
            seccionesBloqueando={seccionesBloqueando}
            errorGuardado={errorGuardado}
            guardando={guardando}
            onCancelar={handleCancelar}
            onGuardar={handleGuardar}
          />
        </div>
      </div>
    </section>
  )
}

const SECCIONES_EDICION: SeccionIndice[] = [
  { id: 'ed-estado', etiqueta: 'Estado', icono: Power },
  { id: 'ed-foto', etiqueta: 'Foto', icono: Camera },
  { id: 'ed-personal', etiqueta: 'Datos personales', icono: UserRound },
  { id: 'ed-profesional', etiqueta: 'Profesional', icono: Briefcase },
  { id: 'ed-especialidades', etiqueta: 'Especialidades', icono: Sparkles },
  { id: 'ed-servicios', etiqueta: 'Servicios', icono: Package },
  { id: 'ed-documentos', etiqueta: 'Documentos', icono: FileText },
  { id: 'ed-disponibilidad', etiqueta: 'Disponibilidad', icono: CalendarDays },
]
