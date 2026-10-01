import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ColaboradorMarketplace } from '@/portal/types'
import {
  getMarketplaceProfessionals,
  type MarketplaceProfessionalDto,
  type MarketplaceSearchResponse,
} from '@/api/public'
import {
  FILTROS_INICIALES,
  type FiltrosMarketplace,
  type OrdenMarketplace,
} from './calculo'
import { DestacadosCarousel } from './DestacadosCarousel'
import { ProfesionalCard } from './ProfesionalCard'
import { Card } from '@/portal/components/Card'

const OPCIONES_ORDEN: { value: OrdenMarketplace; label: string }[] = [
  { value: 'RELEVANCIA', label: 'Relevancia' },
  { value: 'MEJOR_CALIFICADOS', label: 'Mejor calificados' },
  { value: 'MAS_RESENAS', label: 'Más reseñas' },
  { value: 'MENOR_PRECIO', label: 'Menor precio' },
  { value: 'MAYOR_EXPERIENCIA', label: 'Mayor experiencia' },
]

function mapearProfesional(dto: MarketplaceProfessionalDto): ColaboradorMarketplace {
  return {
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
    especialidadIds: dto.especialidad_ids,
    especialidadPrincipalId: dto.especialidad_principal_id ?? '',
    calificacionPromedio: dto.calificacion_promedio,
    cantidadResenas: dto.cantidad_resenas,
    especialidades: dto.especialidad_ids.map((especialidadId) => ({
      especialidadId,
      esPrincipal: especialidadId === dto.especialidad_principal_id,
      aniosExperiencia: dto.anios_experiencia,
      activo: true,
    })),
  }
}

export function MarketplaceScreen() {
  const navigate = useNavigate()
  const [filtros, setFiltros] = useState<FiltrosMarketplace>(FILTROS_INICIALES)
  const [pagina, setPagina] = useState(1)
  const [respuesta, setRespuesta] = useState<MarketplaceSearchResponse | null>(null)
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState(false)
  const [reintento, setReintento] = useState(0)

  useEffect(() => {
    let vigente = true
    const temporizador = window.setTimeout(() => {
      if (!vigente) return
      setCargando(true)
      setErrorCarga(false)
      setRespuesta(null)
      void getMarketplaceProfessionals({
        ...(filtros.busqueda ? { q: filtros.busqueda } : {}),
        ...(filtros.especialidadId ? { especialidadId: filtros.especialidadId } : {}),
        ...(filtros.modalidad ? { modalidad: filtros.modalidad } : {}),
        ...(filtros.calificacionMinima !== null
          ? { calificacionMinima: filtros.calificacionMinima }
          : {}),
        ...(filtros.tarifaMaxima !== null ? { tarifaMaxima: filtros.tarifaMaxima } : {}),
        orden: filtros.orden,
        page: pagina,
        pageSize: 6,
      }).then((resultado) => {
        if (vigente) setRespuesta(resultado)
      }).catch(() => {
        if (vigente) setErrorCarga(true)
      }).finally(() => {
        if (vigente) setCargando(false)
      })
    }, filtros.busqueda ? 250 : 0)

    return () => {
      vigente = false
      window.clearTimeout(temporizador)
    }
  }, [filtros, pagina, reintento])

  const especialidades = respuesta?.especialidades.map((especialidad) => ({
    ...especialidad,
    categoria: especialidad.categoria ?? '',
  })) ?? []
  const destacados = respuesta?.featured.map(mapearProfesional) ?? []
  const profesionales = respuesta?.items.map(mapearProfesional) ?? []
  const total = respuesta?.total ?? 0
  const totalPaginas = respuesta?.total_pages ?? 0
  const paginaActual = respuesta?.page ?? 0

  const actualizarFiltros = (
    patch: Partial<FiltrosMarketplace>,
    reiniciarPagina = true,
  ) => {
    setFiltros((actuales) => ({ ...actuales, ...patch }))
    if (reiniciarPagina) setPagina(1)
  }

  const limpiarFiltros = () => {
    setFiltros(FILTROS_INICIALES)
    setPagina(1)
  }

  const filtrosActivos =
    filtros.busqueda !== '' ||
    filtros.especialidadId !== '' ||
    filtros.tarifaMaxima !== null ||
    filtros.calificacionMinima !== null ||
    filtros.modalidad !== '' ||
    filtros.orden !== 'RELEVANCIA'

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">Marketplace de profesionales</h1>
        <button
          type="button"
          onClick={() => navigate('/app/marketplace/solicitudes')}
          className="mt-3 inline-flex min-h-10 items-center rounded-lg border border-line bg-card px-3 text-sm font-semibold text-navy-700 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          Mis solicitudes
        </button>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          Contadores, abogados y asesores financieros verificados para acompañar a tu empresa.
        </p>
      </div>

      <Card as="section" aria-labelledby="marketplace-filtros">
        <h2 id="marketplace-filtros" className="sr-only">Buscar y filtrar profesionales</h2>
        <label htmlFor="marketplace-busqueda" className="sr-only">
          Buscar por nombre, especialidad o palabra clave
        </label>
        <input
          id="marketplace-busqueda"
          type="search"
          value={filtros.busqueda}
          onChange={(event) => actualizarFiltros({ busqueda: event.target.value })}
          placeholder="Buscar por nombre, especialidad o palabra clave"
          className="min-h-11.5 w-full rounded-xl border border-line bg-card px-3.5 text-[14px] text-ink-900 placeholder:text-ink-500 focus:outline-none focus:ring-2 focus:ring-navy-500/40"
        />

        <div className="mt-3 grid grid-cols-1 items-end gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="marketplace-especialidad" className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">
              Especialidad
            </label>
            <select
              id="marketplace-especialidad"
              value={filtros.especialidadId}
              onChange={(event) => actualizarFiltros({ especialidadId: event.target.value })}
              className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-navy-500/40"
            >
              <option value="">Todas</option>
              {especialidades.map((especialidad) => (
                <option key={especialidad.id} value={especialidad.id}>{especialidad.nombre}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="marketplace-calificacion" className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">
              Calificación mínima
            </label>
            <select
              id="marketplace-calificacion"
              value={filtros.calificacionMinima ?? ''}
              onChange={(event) => actualizarFiltros({
                calificacionMinima: event.target.value ? Number(event.target.value) : null,
              })}
              className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-navy-500/40"
            >
              <option value="">Todas</option>
              <option value="4.5">Desde 4.5</option>
              <option value="4.8">Desde 4.8</option>
            </select>
          </div>

          <div>
            <label htmlFor="marketplace-modalidad" className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">
              Modalidad
            </label>
            <select
              id="marketplace-modalidad"
              value={filtros.modalidad}
              onChange={(event) => actualizarFiltros({
                modalidad: event.target.value as FiltrosMarketplace['modalidad'],
              })}
              className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-navy-500/40"
            >
              <option value="">Todas</option>
              <option value="VIRTUAL">Virtual</option>
              <option value="PRESENCIAL">Presencial</option>
              <option value="AMBAS">Mixta</option>
            </select>
          </div>

          <div>
            <label htmlFor="marketplace-tarifa-maxima" className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">
              Tarifa máxima por hora
            </label>
            <input
              id="marketplace-tarifa-maxima"
              type="number"
              min="0"
              max="1000000000"
              step="0.01"
              inputMode="decimal"
              value={filtros.tarifaMaxima ?? ''}
              onChange={(event) => {
                const rawValue = event.currentTarget.value
                const value = event.currentTarget.valueAsNumber
                if (rawValue === '') {
                  actualizarFiltros({ tarifaMaxima: null })
                } else if (Number.isFinite(value) && value >= 0 && value <= 1_000_000_000) {
                  actualizarFiltros({ tarifaMaxima: value })
                }
              }}
              className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-navy-500/40"
            />
          </div>

          <div>
            <label htmlFor="marketplace-orden" className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">
              Ordenar por
            </label>
            <select
              id="marketplace-orden"
              value={filtros.orden}
              onChange={(event) =>
                actualizarFiltros({ orden: event.target.value as OrdenMarketplace }, false)
              }
              className="min-h-11 w-full rounded-lg border border-line bg-card px-3 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-navy-500/40"
            >
              {OPCIONES_ORDEN.map((opcion) => (
                <option key={opcion.value} value={opcion.value}>
                  {opcion.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={limpiarFiltros}
          disabled={!filtrosActivos}
          className="mt-3 min-h-10 w-full rounded-lg px-2 text-[13px] font-semibold text-navy-600 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 sm:w-auto"
        >
          Limpiar filtros
        </button>
      </Card>

      <DestacadosCarousel
        profesionales={destacados}
        especialidades={especialidades}
        onVerPerfil={(id) => navigate(`/app/marketplace/${id}`)}
      />

      <section aria-labelledby="marketplace-disponibles">
        <div>
          <h2 id="marketplace-disponibles" className="text-[18px] font-semibold text-ink-900">
            Profesionales disponibles
          </h2>
          <p className="mt-1 text-[13px] text-ink-500" aria-live="polite">
            {cargando ? 'Buscando profesionales…' : errorCarga ? 'Resultados no disponibles' : total}{' '}
            {!cargando && !errorCarga && (total === 1 ? 'profesional encontrado' : 'profesionales encontrados')}
          </p>
        </div>

        {cargando ? (
          <div role="status" className="mt-3.5 rounded-xl border border-line bg-card px-5 py-8 text-center text-[13px] text-ink-500">
            Cargando profesionales disponibles…
          </div>
        ) : errorCarga ? (
          <div role="alert" aria-label="marketplace-load-error" className="mt-3.5 rounded-xl border border-danger/30 bg-danger-soft px-5 py-6 text-center">
            <p className="text-[14px] font-semibold text-ink-900">No pudimos cargar el Marketplace.</p>
            <p className="mt-1.5 text-[13px] text-ink-500">Verifica tu conexión e intenta nuevamente.</p>
            <button
              type="button"
              onClick={() => setReintento((actual) => actual + 1)}
              className="mt-4 min-h-11 rounded-lg bg-navy-600 px-4 text-[13px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
            >
              Reintentar
            </button>
          </div>
        ) : total === 0 ? (
          <div
            role="status"
            className="mt-3.5 rounded-xl border border-dashed border-line bg-card px-5 py-10 text-center"
          >
            <p className="text-[14px] font-semibold text-ink-900">
              {filtrosActivos
                ? 'Ningún profesional coincide con tu búsqueda.'
                : 'No hay profesionales disponibles por ahora.'}
            </p>
            <p className="mt-1.5 text-[13px] text-ink-500">
              {filtrosActivos
                ? 'Prueba otra combinación o restablece los filtros.'
                : 'Vuelve más tarde para consultar nuevos perfiles aprobados.'}
            </p>
            {filtrosActivos && (
              <button
                type="button"
                onClick={limpiarFiltros}
                className="mt-4 min-h-11 w-full rounded-lg border border-line bg-card px-4 text-[13px] font-semibold text-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 sm:w-auto"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {profesionales.map((profesional) => (
              <ProfesionalCard
                key={profesional.id}
                profesional={profesional}
                especialidades={especialidades.filter((especialidad) =>
                  profesional.especialidadIds.includes(especialidad.id),
                )}
                onVerPerfil={(id) => navigate(`/app/marketplace/${id}`)}
              />
            ))}
          </div>
        )}

        {totalPaginas > 1 && !cargando && !errorCarga && (
          <nav aria-label="Páginas de profesionales" className="mt-4 flex justify-center gap-1.5">
            {Array.from({ length: totalPaginas }, (_, indice) => indice + 1).map(
              (numero) => (
                <button
                  key={numero}
                  type="button"
                  onClick={() => setPagina(numero)}
                  aria-current={paginaActual === numero ? 'page' : undefined}
                  aria-label={`Ir a la página ${numero}`}
                  className={`min-h-10 min-w-10 rounded-lg border px-2 text-[12.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                    paginaActual === numero
                      ? 'border-navy-600 bg-navy-600 text-white'
                      : 'border-line bg-card text-ink-700'
                  }`}
                >
                  {numero}
                </button>
              ),
            )}
          </nav>
        )}
      </section>

    </section>
  )
}
