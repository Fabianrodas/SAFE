import { useEffect, useRef, useState, type RefObject } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { ApiRequestError, getMarketplaceProfessionalProfile, type MarketplaceProfileResponse } from '@/api/public'
import type {
  ColaboradorMarketplace,
  EspecialidadProfesional,
  HorarioDisponibilidad,
  ServicioProfesional,
} from '@/portal/types'
import { PerfilProfesionalContenido } from './PerfilProfesionalContenido'
import { ReservaModal } from './ReservaModal'

function EstadoPerfil({
  titulo,
  descripcion,
  onVolver,
  tituloRef,
  onReintentar,
}: {
  titulo: string
  descripcion: string
  onVolver: () => void
  tituloRef: RefObject<HTMLHeadingElement>
  onReintentar?: () => void
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="rounded-xl border border-dashed border-line bg-card px-5 py-10 text-center">
        <div role="status">
          <h1 ref={tituloRef} tabIndex={-1} className="text-[22px] font-bold text-ink-900 outline-none">
            {titulo}
          </h1>
          <p className="mt-2 text-[13.5px] text-ink-500">{descripcion}</p>
        </div>
        {onReintentar && (
          <button type="button" onClick={onReintentar} className="mt-4 min-h-11 rounded-lg bg-navy-600 px-4 text-[13px] font-semibold text-white">
            Reintentar
          </button>
        )}
        <button
          type="button"
          onClick={onVolver}
          className="mt-4 min-h-11 rounded-lg border border-line bg-card px-4 text-[13px] font-semibold text-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          Volver a Marketplace
        </button>
      </div>
    </section>
  )
}

function mapearPerfil(response: MarketplaceProfileResponse): {
  profesional: ColaboradorMarketplace
  servicios: ServicioProfesional[]
  horarios: HorarioDisponibilidad[]
  especialidades: EspecialidadProfesional[]
} {
  const dto = response.profesional
  return {
    profesional: {
      id: dto.id,
      nombres: dto.nombres,
      apellidos: dto.apellidos,
      areaEspecializacion: dto.area_especializacion,
      profesion: dto.profesion,
      ...(dto.trabajo_actual ? { trabajoActual: dto.trabajo_actual } : {}),
      descripcionProfesional: dto.descripcion_profesional,
      modalidadAtencion: dto.modalidad_atencion,
      paisAtencion: dto.pais_atencion,
      ciudadAtencion: dto.ciudad_atencion,
      zonaHoraria: dto.zona_horaria,
      tarifaReferencial: dto.tarifa_referencial,
      aniosExperiencia: dto.anios_experiencia,
      cvVisible: dto.cv_visible,
      estadoDisponibilidad: dto.estado_disponibilidad,
      visibleMarketplace: dto.visible_marketplace,
      estado: dto.estado,
      especialidadIds: response.especialidades.map((item) => item.id),
      especialidadPrincipalId: dto.especialidad_principal_id ?? '',
      calificacionPromedio: dto.calificacion_promedio,
      cantidadResenas: dto.cantidad_resenas,
      ...(dto.cv_url ? { cvUrl: dto.cv_url } : {}),
      ...(dto.foto_perfil_url ? { fotoPerfilUrl: dto.foto_perfil_url } : {}),
      especialidades: response.especialidades.map((item) => ({
        especialidadId: item.id,
        esPrincipal: item.id === dto.especialidad_principal_id,
        aniosExperiencia: dto.anios_experiencia,
        activo: true,
      })),
    },
    servicios: response.servicios.map((item) => ({
      id: item.id,
      colaboradorId: dto.id,
      nombre: item.nombre,
      descripcion: item.descripcion ?? '',
      duracionEstimadaMinutos: item.duracion_estimada_minutos ?? 0,
      tarifaReferencial: Number(item.tarifa_referencial),
      modalidad: item.modalidad,
      activo: true,
    })),
    horarios: response.horarios.map((item) => ({
      id: item.id,
      colaboradorId: dto.id,
      diaSemana: item.dia_semana as HorarioDisponibilidad['diaSemana'],
      horaInicio: item.hora_inicio.slice(0, 5),
      horaFin: item.hora_fin.slice(0, 5),
      modalidad: item.modalidad,
      activo: true,
    })),
    especialidades: response.especialidades.map((item) => ({
      id: item.id,
      codigo: item.codigo,
      nombre: item.nombre,
      categoria: item.categoria ?? '',
    })),
  }
}

export function PerfilProfesionalScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const [resultado, setResultado] = useState<
    | { clave: string; tipo: 'ok'; datos: ReturnType<typeof mapearPerfil> }
    | { clave: string; tipo: 'not-found' }
    | { clave: string; tipo: 'error' }
    | null
  >(null)
  const [reintento, setReintento] = useState(0)
  const [profesionalSolicitud, setProfesionalSolicitud] = useState<ColaboradorMarketplace | null>(null)
  const tituloPaginaRef = useRef<HTMLHeadingElement>(null)
  const volverAlMarketplace = () => navigate('/app/marketplace')

  useEffect(() => {
    window.scrollTo(0, 0)
    const frame = window.requestAnimationFrame(() => tituloPaginaRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [id])

  const clave = `${id ?? ''}:${reintento}`
  useEffect(() => {
    let vigente = true
    if (!id) return () => { vigente = false }
    void getMarketplaceProfessionalProfile(id).then((response) => {
      if (vigente) setResultado({ clave, tipo: 'ok', datos: mapearPerfil(response) })
    }).catch((error: unknown) => {
      if (!vigente) return
      setResultado({ clave, tipo: error instanceof ApiRequestError && error.status === 404 ? 'not-found' : 'error' })
    })
    return () => { vigente = false }
  }, [id, clave])

  const resultadoActual = resultado?.clave === clave ? resultado : null

  if (!id || resultadoActual?.tipo === 'not-found') {
    return <EstadoPerfil titulo="Profesional no encontrado" descripcion="No encontramos un perfil profesional con ese identificador." onVolver={volverAlMarketplace} tituloRef={tituloPaginaRef} />
  }
  if (!resultadoActual) {
    return <EstadoPerfil titulo="Cargando perfil profesional" descripcion="Consultando los datos públicos del profesional." onVolver={volverAlMarketplace} tituloRef={tituloPaginaRef} />
  }
  if (resultadoActual.tipo === 'error') {
    return <EstadoPerfil titulo="No pudimos cargar el perfil" descripcion="Verifica tu conexión e intenta nuevamente." onVolver={volverAlMarketplace} tituloRef={tituloPaginaRef} onReintentar={() => setReintento((value) => value + 1)} />
  }

  const datos = resultadoActual.datos
  const { profesional, servicios, horarios, especialidades } = datos
  return (
    <section className="flex flex-col gap-4.5">
      <nav aria-label="Migas de pan" className="flex min-h-10 items-center gap-2 text-[13px]">
        <button type="button" onClick={volverAlMarketplace} className="flex min-h-10 items-center gap-1.5 font-semibold text-navy-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Marketplace
        </button>
        <span aria-hidden="true" className="text-ink-500">/</span>
        <span aria-current="page" className="truncate text-ink-500">Perfil profesional</span>
      </nav>
      <PerfilProfesionalContenido
        profesional={profesional}
        servicios={servicios}
        horarios={horarios}
        resenas={[]}
        especialidadesPublicas={especialidades}
        modo="marketplace"
        onSolicitarContacto={() => setProfesionalSolicitud(profesional)}
        tituloRef={tituloPaginaRef}
      />
      {profesionalSolicitud && servicios.length > 0 && (
        <ReservaModal abierto profesional={profesionalSolicitud} servicios={servicios} onCerrar={() => setProfesionalSolicitud(null)} />
      )}
    </section>
  )
}
