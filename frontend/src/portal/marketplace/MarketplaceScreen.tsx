import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ClipboardList, Search, SlidersHorizontal, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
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
import { AYUDA_MARKETPLACE } from './ayudas-campos'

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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Marketplace de profesionales</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">
            Contadores, abogados y asesores financieros verificados para acompañar a tu empresa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/app/marketplace/solicitudes')}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-card px-3.5 text-sm font-semibold text-navy-700 transition-[background-color,transform] duration-[var(--dur-fast)] hover:bg-surface active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
        >
          <ClipboardList className="h-4 w-4" aria-hidden="true" />
          Mis solicitudes
        </button>
      </div>

      <section aria-labelledby="marketplace-filtros" className="flex flex-col gap-3 rounded-xl border border-line bg-card p-3">
        <h2 id="marketplace-filtros" className="sr-only">Buscar y filtrar profesionales</h2>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
          <label htmlFor="marketplace-busqueda" className="sr-only">
            Buscar por nombre, especialidad o palabra clave
          </label>
          <input
            id="marketplace-busqueda"
            type="search"
            value={filtros.busqueda}
            onChange={(event) => actualizarFiltros({ busqueda: event.target.value })}
            placeholder="Buscar por nombre, especialidad o palabra clave"
            className="min-h-11 w-full rounded-lg border border-line bg-surface/50 pl-9 pr-3.5 text-[14px] text-ink-900 placeholder:text-ink-500 focus:bg-card focus:outline-none focus:ring-2 focus:ring-navy-500/40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-ink-500" aria-hidden="true" />
          <FiltroChip id="marketplace-especialidad" etiqueta="Especialidad" activo={filtros.especialidadId !== ''}>
            <select
              id="marketplace-especialidad"
              aria-label="Especialidad"
              value={filtros.especialidadId}
              onChange={(event) => actualizarFiltros({ especialidadId: event.target.value })}
              className={SELECT_CHIP}
            >
              <option value="">Todas</option>
              {especialidades.map((especialidad) => (
                <option key={especialidad.id} value={especialidad.id}>{especialidad.nombre}</option>
              ))}
            </select>
          </FiltroChip>
          <FiltroChip id="marketplace-calificacion" etiqueta="Calificación" activo={filtros.calificacionMinima !== null}>
            <select
              id="marketplace-calificacion"
              aria-label="Calificación mínima"
              value={filtros.calificacionMinima ?? ''}
              onChange={(event) => actualizarFiltros({
                calificacionMinima: event.target.value ? Number(event.target.value) : null,
              })}
              className={SELECT_CHIP}
            >
              <option value="">Todas</option>
              <option value="4.5">Desde 4.5</option>
              <option value="4.8">Desde 4.8</option>
            </select>
          </FiltroChip>
          <AyudaInfo tema="Calificación" texto={AYUDA_MARKETPLACE.calificacion} />
          <FiltroChip id="marketplace-modalidad" etiqueta="Modalidad" activo={filtros.modalidad !== ''}>
            <select
              id="marketplace-modalidad"
              aria-label="Modalidad"
              value={filtros.modalidad}
              onChange={(event) => actualizarFiltros({
                modalidad: event.target.value as FiltrosMarketplace['modalidad'],
              })}
              className={SELECT_CHIP}
            >
              <option value="">Todas</option>
              <option value="VIRTUAL">Virtual</option>
              <option value="PRESENCIAL">Presencial</option>
              <option value="AMBAS">Mixta</option>
            </select>
          </FiltroChip>
          <AyudaInfo tema="Modalidad de atención" texto={AYUDA_MARKETPLACE.modalidad} />
          <FiltroChip id="marketplace-tarifa-maxima" etiqueta="Tarifa hasta $" activo={filtros.tarifaMaxima !== null}>
            <input
              id="marketplace-tarifa-maxima"
              aria-label="Tarifa máxima por hora"
              type="number"
              min="0"
              max="1000000000"
              step="0.01"
              inputMode="decimal"
              placeholder="cualquiera"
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
              className="w-24 bg-transparent text-[13px] font-semibold text-ink-900 placeholder:font-normal placeholder:text-ink-500 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            />
          </FiltroChip>
          <span className="ml-auto" />
          <FiltroChip id="marketplace-orden" etiqueta="Ordenar" activo={false}>
            <select
              id="marketplace-orden"
              aria-label="Ordenar por"
              value={filtros.orden}
              onChange={(event) =>
                actualizarFiltros({ orden: event.target.value as OrdenMarketplace }, false)
              }
              className={SELECT_CHIP}
            >
              {OPCIONES_ORDEN.map((opcion) => (
                <option key={opcion.value} value={opcion.value}>
                  {opcion.label}
                </option>
              ))}
            </select>
          </FiltroChip>
          {filtrosActivos && (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-navy-600 hover:bg-navy-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Limpiar filtros
            </button>
          )}
        </div>
      </section>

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

const SELECT_CHIP = 'cursor-pointer appearance-none bg-transparent pr-5 text-[13px] font-semibold text-ink-900 focus:outline-none'

/** Filtro compacto en forma de píldora: etiqueta y valor en una sola línea. */
function FiltroChip({ id, etiqueta, activo, children }: { id: string; etiqueta: string; activo: boolean; children: ReactNode }) {
  return (
    <label
      htmlFor={id}
      className={`relative inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors duration-[var(--dur-fast)] focus-within:ring-2 focus-within:ring-navy-500/40 ${
        activo ? 'border-navy-500 bg-navy-100 text-navy-700' : 'border-line bg-card text-ink-500 hover:bg-surface'
      }`}
    >
      <span>{etiqueta}:</span>
      {children}
      {id !== 'marketplace-tarifa-maxima' && <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-ink-500" aria-hidden="true" />}
    </label>
  )
}
