import { useMemo, useState } from 'react'
import {
  Calculator,
  CalendarClock,
  CreditCard,
  FileSpreadsheet,
  Gauge,
  Play,
  PlayCircle,
  Rocket,
  Search,
  Store,
  VideoOff,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { VideoTutorial } from '@/portal/types'
import { Pagination } from '@/portal/components/Pagination'
import { VideoModal } from './VideoModal'

const TAMANO_PAGINA = 6

/** Portada por categoría cuando el tutorial no tiene miniatura: tono de marca + ícono del módulo. */
const PORTADAS: Record<string, { icono: LucideIcon; tono: string }> = {
  'Primeros pasos': { icono: Rocket, tono: 'from-navy-500 to-navy-700' },
  'Estados Financieros': { icono: FileSpreadsheet, tono: 'from-navy-600 to-emerald-deep' },
  'Indicadores Financieros': { icono: Gauge, tono: 'from-emerald-brand to-emerald-deep' },
  'Obligaciones Tributarias': { icono: CalendarClock, tono: 'from-amber-brand to-amber-deep' },
  Simulador: { icono: Calculator, tono: 'from-navy-500 to-emerald-deep' },
  Marketplace: { icono: Store, tono: 'from-emerald-deep to-navy-700' },
  'Mi Plan': { icono: CreditCard, tono: 'from-navy-700 to-navy-500' },
}
const PORTADA_GENERICA = { icono: PlayCircle, tono: 'from-navy-600 to-navy-700' }

export function TutorialesGrid({
  titulo,
  descripcion,
  categorias,
  tutoriales,
}: {
  titulo: string
  descripcion: string
  categorias: readonly string[]
  tutoriales: VideoTutorial[]
}) {
  const [categoria, setCategoria] = useState<string>('Todos')
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)
  const [videoAbierto, setVideoAbierto] = useState<VideoTutorial | null>(null)

  const conteoPorCategoria = useMemo(() => {
    const conteo = new Map<string, number>([['Todos', tutoriales.length]])
    for (const t of tutoriales) conteo.set(t.categoria, (conteo.get(t.categoria) ?? 0) + 1)
    return conteo
  }, [tutoriales])

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return tutoriales.filter(
      (t) =>
        (categoria === 'Todos' || t.categoria === categoria) &&
        (!q || t.titulo.toLowerCase().includes(q) || t.descripcion.toLowerCase().includes(q)),
    )
  }, [categoria, busqueda, tutoriales])

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / TAMANO_PAGINA))
  const paginaActual = Math.min(pagina, totalPaginas)
  const visibles = filtrados.slice((paginaActual - 1) * TAMANO_PAGINA, paginaActual * TAMANO_PAGINA)
  const hayFiltros = categoria !== 'Todos' || busqueda.trim() !== ''

  const limpiarFiltros = () => {
    setCategoria('Todos')
    setBusqueda('')
    setPagina(1)
  }

  return (
    <section className="flex flex-col gap-4.5 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">{titulo}</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">{descripcion}</p>
        </div>
        {tutoriales.length > 0 && (
          <p className="text-[13px] font-semibold text-ink-500">
            {tutoriales.length} {tutoriales.length === 1 ? 'tutorial' : 'tutoriales'}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="relative max-w-[520px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value)
              setPagina(1)
            }}
            placeholder="Buscar por título o descripción"
            aria-label="Buscar tutoriales"
            className="min-h-11 w-full rounded-xl border border-line bg-card pl-10 pr-3.5 text-[14px] text-ink-900 placeholder:text-ink-500 focus-visible:border-navy-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/30"
          />
        </div>

        <div
          role="group"
          aria-label="Categorías"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&>*]:shrink-0"
        >
          {categorias
            // Las categorías sin videos no filtran nada: se ocultan para no llenar la fila de botones vacíos.
            .filter((c) => c === 'Todos' || (conteoPorCategoria.get(c) ?? 0) > 0)
            .map((c) => {
            const activo = categoria === c
            const cantidad = conteoPorCategoria.get(c) ?? 0
            return (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCategoria(c)
                  setPagina(1)
                }}
                aria-pressed={activo}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                  activo
                    ? 'border-navy-600 bg-navy-600 text-white'
                    : 'border-line bg-card text-ink-700 hover:border-ink-500'
                }`}
              >
                {c}
                {cantidad > 0 && (
                  <span
                    aria-hidden="true"
                    className={`num rounded-full px-1.5 text-[11px] ${activo ? 'bg-white/20 text-white' : 'bg-surface text-ink-500'}`}
                  >
                    {cantidad}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {tutoriales.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-card px-5 py-12 text-center">
          <span aria-hidden="true" className="mb-3 grid size-12 place-items-center rounded-full bg-navy-500/10 text-navy-600 dark:text-navy-100">
            <PlayCircle className="size-6" />
          </span>
          <p className="text-[15px] font-semibold text-ink-900">Todavía no hay tutoriales publicados</p>
          <p className="mt-1 max-w-md text-[13.5px] text-ink-500">
            Cuando el equipo de SAFE publique videos para tu perfil, aparecerán aquí ordenados por módulo.
          </p>
        </div>
      ) : visibles.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-card px-5 py-10 text-center">
          <span aria-hidden="true" className="mb-3 grid size-11 place-items-center rounded-full bg-surface text-ink-500">
            <Search className="size-5" />
          </span>
          <p className="text-[14px] font-semibold text-ink-900">No encontramos tutoriales con esos filtros.</p>
          {hayFiltros && (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-navy-700 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 dark:text-navy-100"
            >
              <X className="size-4" aria-hidden="true" />
              Limpiar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="stagger-children grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibles.map((t) => {
            const portada = PORTADAS[t.categoria] ?? PORTADA_GENERICA
            const IconoPortada = portada.icono
            const noDisponible = t.recurso_disponible === false
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setVideoAbierto(t)}
                className="card-lift group flex flex-col overflow-hidden rounded-2xl border border-line bg-card text-left text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
              >
                <span className={`relative block aspect-video w-full overflow-hidden bg-linear-to-br ${portada.tono}`}>
                  {t.url_miniatura ? (
                    <img src={t.url_miniatura} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  ) : (
                    <IconoPortada aria-hidden="true" className="absolute -bottom-4 -right-3 size-28 text-white/15" />
                  )}
                  <span aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-navy-900/50 via-transparent to-transparent" />
                  <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
                    <span className="grid size-12 place-items-center rounded-full bg-white/95 text-navy-700 shadow-[var(--shadow-card)] transition-transform duration-200 group-hover:scale-110">
                      {noDisponible ? <VideoOff className="size-5" /> : <Play className="ml-0.5 size-5 fill-current" />}
                    </span>
                  </span>
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-navy-900/60 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                    {t.categoria}
                  </span>
                  <span className="num absolute bottom-2.5 right-2.5 rounded-md bg-navy-900/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {t.duracion}
                  </span>
                </span>
                <span className="flex flex-1 flex-col gap-1 p-4">
                  <span className="text-[15px] font-semibold leading-snug">{t.titulo}</span>
                  {t.descripcion && <span className="line-clamp-2 text-[13px] leading-relaxed text-ink-500">{t.descripcion}</span>}
                  {noDisponible ? (
                    <span className="mt-auto pt-1.5 text-[12px] font-semibold text-amber-deep dark:text-amber-brand">Video no disponible</span>
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <Pagination paginaActual={paginaActual} totalPaginas={totalPaginas} onChange={setPagina} ariaLabel="Paginación de tutoriales" />

      <VideoModal key={videoAbierto?.id ?? 'closed'} tutorial={videoAbierto} onCerrar={() => setVideoAbierto(null)} />
    </section>
  )
}
