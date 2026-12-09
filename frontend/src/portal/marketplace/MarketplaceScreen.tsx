import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowUpDown,
  CalendarCheck,
  ChevronDown,
  ClipboardList,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { usePortalData } from '@/portal/PortalDataContext'
import { AYUDA_MARKETPLACE } from './ayudas-campos'
import { useNavigate } from 'react-router-dom'
import type { ColaboradorMarketplace } from '@/portal/types'
import {
  getMarketplaceProfessionals,
  type MarketplaceProfessionalDto,
  type MarketplaceSearchResponse,
} from '@/api/public'
import {
  FILTROS_INICIALES,
  filtrarProfesionales,
  ordenarProfesionales,
  paginar,
  type FiltrosMarketplace,
  type OrdenMarketplace,
} from './calculo'
import { DestacadosCarousel } from './DestacadosCarousel'
import { ProfesionalCard } from './ProfesionalCard'

const OPCIONES_ORDEN: { value: OrdenMarketplace; label: string }[] = [
  { value: 'RELEVANCIA', label: 'Relevancia' },
  { value: 'MEJOR_CALIFICADOS', label: 'Mejor calificados' },
  { value: 'MAS_RESENAS', label: 'Más reseñas' },
  { value: 'MENOR_PRECIO', label: 'Menor precio' },
  { value: 'MAYOR_EXPERIENCIA', label: 'Mayor experiencia' },
]

const SELECT_PILL =
  'field-sizing-content max-w-[12rem] cursor-pointer appearance-none truncate bg-transparent pr-5 text-[13px] font-semibold text-ink-900 focus:outline-none'

/** Filtro compacto: etiqueta visible corta, nombre accesible completo, borde marcado si está activo. */
function FiltroPill({
  id,
  etiqueta,
  etiquetaCorta,
  activo = false,
  icono,
  sinChevron = false,
  children,
}: {
  id: string
  etiqueta: string
  etiquetaCorta?: string
  activo?: boolean
  icono?: ReactNode
  sinChevron?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'relative inline-flex min-h-9 items-center gap-1.5 rounded-full border bg-card pl-3.5 pr-3 transition-colors focus-within:ring-2 focus-within:ring-navy-500/40',
        activo ? 'border-navy-600 bg-navy-100/60 dark:bg-white/10' : 'border-line hover:border-ink-500',
      )}
    >
      {icono && <span className="text-ink-500">{icono}</span>}
      <label htmlFor={id} className="whitespace-nowrap text-[13px] text-ink-500">
        {etiquetaCorta ? (
          <>
            <span aria-hidden="true">{etiquetaCorta}</span>
            <span className="sr-only">{etiqueta}</span>
          </>
        ) : (
          etiqueta
        )}
      </label>
      {children}
      {!sinChevron && (
        <ChevronDown className="pointer-events-none absolute right-3 size-3.5 text-ink-500" aria-hidden="true" />
      )}
    </div>
  )
}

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
  const { empresaActiva, isReadOnlyTour, tourData, companyContextLoading, companyContextUnavailable } = usePortalData()
  const [filtros, setFiltros] = useState<FiltrosMarketplace>(FILTROS_INICIALES)
  const [pagina, setPagina] = useState(1)
  const [carga, setCarga] = useState<{ clave: string; respuesta: MarketplaceSearchResponse | null } | null>(null)
  const [reintento, setReintento] = useState(0)
  const clave = JSON.stringify([empresaActiva?.id, filtros, pagina, reintento])
  const resultadoVigente = !isReadOnlyTour && carga?.clave === clave ? carga : null
  const respuesta = resultadoVigente?.respuesta ?? null
  const cargando = !isReadOnlyTour && resultadoVigente === null
  const errorCarga = resultadoVigente?.respuesta === null

  useEffect(() => {
    if (isReadOnlyTour || companyContextLoading || companyContextUnavailable) return
    let vigente = true
    const temporizador = window.setTimeout(() => {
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
        if (vigente) setCarga({ clave, respuesta: resultado })
      }).catch(() => {
        if (vigente) setCarga({ clave, respuesta: null })
      })
    }, filtros.busqueda ? 250 : 0)

    return () => {
      vigente = false
      window.clearTimeout(temporizador)
    }
  }, [clave, filtros, pagina, isReadOnlyTour, companyContextLoading, companyContextUnavailable])

  const especialidadesTour = tourData?.ESPECIALIDADES_PROFESIONALES ?? []
  const profesionalesTour = useMemo(() => {
    if (!tourData) return []
    const filtrados = filtrarProfesionales({
      profesionales: tourData.COLABORADORES_MARKETPLACE,
      especialidades: tourData.ESPECIALIDADES_PROFESIONALES,
      filtros,
    })
    return ordenarProfesionales({
      profesionales: filtrados,
      especialidades: tourData.ESPECIALIDADES_PROFESIONALES,
      orden: filtros.orden,
      busqueda: filtros.busqueda,
    })
  }, [filtros, tourData])
  const paginaTour = useMemo(() => paginar({ profesionales: profesionalesTour, paginaSolicitada: pagina, porPagina: 6 }), [profesionalesTour, pagina])

  const especialidades = isReadOnlyTour ? especialidadesTour : respuesta?.especialidades.map((especialidad) => ({
    ...especialidad,
    categoria: especialidad.categoria ?? '',
  })) ?? []
  const destacados = isReadOnlyTour
    ? profesionalesTour.slice(0, 3)
    : respuesta?.featured.map(mapearProfesional) ?? []
  const profesionales = isReadOnlyTour ? paginaTour.items : respuesta?.items.map(mapearProfesional) ?? []
  const total = isReadOnlyTour ? profesionalesTour.length : respuesta?.total ?? 0
  const totalPaginas = isReadOnlyTour ? paginaTour.totalPaginas : respuesta?.total_pages ?? 0
  const paginaActual = isReadOnlyTour ? paginaTour.pagina : respuesta?.page ?? 0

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

  const cantidadFiltros = [
    filtros.especialidadId !== '',
    filtros.calificacionMinima !== null,
    filtros.modalidad !== '',
    filtros.tarifaMaxima !== null,
  ].filter(Boolean).length

  return (
    <section className="flex flex-col gap-6">
      <header className="hero-gradient relative overflow-hidden rounded-2xl px-5 py-6 text-white shadow-[var(--shadow-float)] sm:px-8 sm:py-8">
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-emerald-brand/25 blur-3xl" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 size-64 rounded-full bg-navy-500/40 blur-3xl" />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-emerald-brand">Marketplace</p>
            <h1 className="mt-1.5 text-[28px] font-bold leading-tight sm:text-[32px]">Marketplace de profesionales</h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-white/80">
              Contadores, abogados y asesores financieros verificados para acompañar a tu empresa.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/app/marketplace/solicitudes')}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <ClipboardList className="size-4" aria-hidden="true" />
            Mis solicitudes
          </button>
        </div>

        <div className="relative mt-6">
          <h2 id="marketplace-filtros" className="sr-only">Buscar y filtrar profesionales</h2>
          <label htmlFor="marketplace-busqueda" className="sr-only">
            Buscar por nombre, especialidad o palabra clave
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-500" aria-hidden="true" />
          <input
            id="marketplace-busqueda"
            type="search"
            value={filtros.busqueda}
            onChange={(event) => actualizarFiltros({ busqueda: event.target.value })}
            placeholder="Buscar por nombre, especialidad o palabra clave"
            className="min-h-13 w-full rounded-xl border border-transparent bg-card pl-12 pr-4 text-[15px] text-ink-900 shadow-[var(--shadow-card)] placeholder:text-ink-500 focus:outline-none focus:ring-4 focus:ring-emerald-brand/40"
          />
        </div>

        <ul className="relative mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-white/85">
          <li className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-emerald-brand" aria-hidden="true" />
            Perfiles verificados por SAFE
          </li>
          <li className="inline-flex items-center gap-1.5">
            <Star className="size-4 fill-amber-brand text-amber-brand" aria-hidden="true" />
            Reseñas de empresas reales
          </li>
          <li className="inline-flex items-center gap-1.5">
            <CalendarCheck className="size-4 text-emerald-brand" aria-hidden="true" />
            Agenda y pago en un solo lugar
          </li>
        </ul>
      </header>

      <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="Filtros"
        className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0"
      >
        <span className="mr-1 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-700">
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Filtrar
        </span>

        <FiltroPill id="marketplace-especialidad" etiqueta="Especialidad" activo={filtros.especialidadId !== ''}>
          <select
            id="marketplace-especialidad"
            value={filtros.especialidadId}
            onChange={(event) => actualizarFiltros({ especialidadId: event.target.value })}
            className={SELECT_PILL}
          >
            <option value="">Todas</option>
            {especialidades.map((especialidad) => (
              <option key={especialidad.id} value={especialidad.id}>{especialidad.nombre}</option>
            ))}
          </select>
        </FiltroPill>

        <FiltroPill id="marketplace-calificacion" etiqueta="Calificación mínima" etiquetaCorta="Calificación" activo={filtros.calificacionMinima !== null}>
          <select
            id="marketplace-calificacion"
            value={filtros.calificacionMinima ?? ''}
            onChange={(event) => actualizarFiltros({
              calificacionMinima: event.target.value ? Number(event.target.value) : null,
            })}
            className={SELECT_PILL}
          >
            <option value="">Todas</option>
            <option value="4.5">Desde 4.5</option>
            <option value="4.8">Desde 4.8</option>
          </select>
        </FiltroPill>
        <AyudaInfo tema="Calificación" texto={AYUDA_MARKETPLACE.calificacion} />

        <FiltroPill id="marketplace-modalidad" etiqueta="Modalidad" activo={filtros.modalidad !== ''}>
          <select
            id="marketplace-modalidad"
            value={filtros.modalidad}
            onChange={(event) => actualizarFiltros({
              modalidad: event.target.value as FiltrosMarketplace['modalidad'],
            })}
            className={SELECT_PILL}
          >
            <option value="">Todas</option>
            <option value="VIRTUAL">Virtual</option>
            <option value="PRESENCIAL">Presencial</option>
            <option value="AMBAS">Mixta</option>
          </select>
        </FiltroPill>
        <AyudaInfo tema="Modalidad de atención" texto={AYUDA_MARKETPLACE.modalidad} />

        <FiltroPill id="marketplace-tarifa-maxima" etiqueta="Tarifa máxima por hora" etiquetaCorta="Hasta $" activo={filtros.tarifaMaxima !== null} sinChevron>
          <input
            id="marketplace-tarifa-maxima"
            type="number"
            min="0"
            max="1000000000"
            step="0.01"
            inputMode="decimal"
            placeholder="—"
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
            className="w-16 bg-transparent text-[13px] font-semibold text-ink-900 [appearance:textfield] placeholder:text-ink-500 focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="text-[13px] text-ink-500" aria-hidden="true">/h</span>
        </FiltroPill>

        {(cantidadFiltros > 0 || filtrosActivos) && (
          <button
            type="button"
            onClick={limpiarFiltros}
            className="animate-safe-fade-in inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-navy-600 hover:bg-navy-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:hover:bg-white/10"
          >
            <X className="size-3.5" aria-hidden="true" />
            Limpiar filtros{cantidadFiltros > 0 ? ` (${cantidadFiltros})` : ''}
          </button>
        )}

        <div className="sm:ml-auto">
          <FiltroPill id="marketplace-orden" etiqueta="Ordenar por" icono={<ArrowUpDown className="size-3.5" aria-hidden="true" />}>
            <select
              id="marketplace-orden"
              value={filtros.orden}
              onChange={(event) =>
                actualizarFiltros({ orden: event.target.value as OrdenMarketplace }, false)
              }
              className={SELECT_PILL}
            >
              {OPCIONES_ORDEN.map((opcion) => (
                <option key={opcion.value} value={opcion.value}>
                  {opcion.label}
                </option>
              ))}
            </select>
          </FiltroPill>
        </div>
      </div>
      </div>

      <DestacadosCarousel
        profesionales={destacados}
        especialidades={especialidades}
        onVerPerfil={(id) => navigate(`/app/marketplace/${id}`)}
      />

      <section aria-labelledby="marketplace-disponibles">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-navy-100 text-navy-700" aria-hidden="true">
            <Users className="size-4" />
          </span>
          <div>
          <h2 id="marketplace-disponibles" className="text-[18px] font-semibold leading-tight text-ink-900">
            Profesionales disponibles
          </h2>
          <p className="text-[13px] text-ink-500" aria-live="polite">
            {cargando ? 'Buscando profesionales…' : errorCarga ? 'Resultados no disponibles' : total}{' '}
            {!cargando && !errorCarga && (total === 1 ? 'profesional encontrado' : 'profesionales encontrados')}
          </p>
          </div>
        </div>

        {cargando ? (
          <div role="status" className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <span className="sr-only">Cargando profesionales disponibles…</span>
            {[0, 1, 2].map((n) => (
              <div key={n} aria-hidden="true" className="flex h-[300px] flex-col gap-4 rounded-2xl border border-line bg-card p-5">
                <div className="flex gap-3.5">
                  <div className="size-14 animate-pulse rounded-2xl bg-surface" />
                  <div className="flex flex-1 flex-col gap-2 pt-1">
                    <div className="h-4 w-2/3 animate-pulse rounded bg-surface" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-surface" />
                  </div>
                </div>
                <div className="h-3 w-full animate-pulse rounded bg-surface" />
                <div className="h-3 w-5/6 animate-pulse rounded bg-surface" />
                <div className="mt-auto h-11 w-full animate-pulse rounded-lg bg-surface" />
              </div>
            ))}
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
            className="mt-3.5 flex flex-col items-center rounded-2xl border border-dashed border-line bg-card px-5 py-12 text-center"
          >
            <span className="mb-3 grid size-12 place-items-center rounded-full bg-navy-100 text-navy-700" aria-hidden="true">
              <Search className="size-5" />
            </span>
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
          <div className="stagger-children mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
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
