import { useMemo, useState } from 'react'
import { ChevronRight, Search, X } from 'lucide-react'
import { Pagination } from '@/portal/components/Pagination'
import { buscarSolicitudesPorEmpresa } from '@/portal/colaborador/calculo'
import { formatFecha } from '@/portal/obligaciones/formato'
import type { CollaboratorRequest } from './request-mapping'
import { ESTADO_LABEL, ESTADO_PILL, ESTADO_PUNTO, ESTADO_TONO } from './estado'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_SOLICITUDES } from './ayudas-campos'

const POR_PAGINA = 5

type Filtro = 'TODAS' | 'POR_RESPONDER' | 'ACEPTADAS' | 'FINALIZADAS' | 'RECHAZADAS' | 'CERRADAS'

const FILTROS: { id: Filtro; etiqueta: string; estados: CollaboratorRequest['estado'][] }[] = [
  { id: 'TODAS', etiqueta: 'Todas', estados: ['ENVIADA', 'ACEPTADA', 'CONTACTO_LIBERADO', 'RECHAZADA', 'FINALIZADA', 'CANCELADA', 'CADUCADA'] },
  { id: 'POR_RESPONDER', etiqueta: 'Por responder', estados: ['ENVIADA'] },
  { id: 'ACEPTADAS', etiqueta: 'Aceptadas', estados: ['ACEPTADA', 'CONTACTO_LIBERADO'] },
  { id: 'FINALIZADAS', etiqueta: 'Finalizadas', estados: ['FINALIZADA'] },
  { id: 'RECHAZADAS', etiqueta: 'Rechazadas', estados: ['RECHAZADA'] },
  { id: 'CERRADAS', etiqueta: 'Canceladas o vencidas', estados: ['CANCELADA', 'CADUCADA'] },
]

const PUNTO_FILTRO: Partial<Record<Filtro, string>> = {
  POR_RESPONDER: 'bg-amber-brand',
  ACEPTADAS: 'bg-emerald-brand',
  FINALIZADAS: 'bg-emerald-brand',
  RECHAZADAS: 'bg-destructive',
  CERRADAS: 'bg-ink-500',
}

export function HistorialSolicitudes({
  solicitudes,
  onVerDetalle,
}: {
  solicitudes: CollaboratorRequest[]
  onVerDetalle: (solicitud: CollaboratorRequest) => void
}) {
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('TODAS')
  const [pagina, setPagina] = useState(1)

  const conteo = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.id, solicitudes.filter((s) => f.estados.includes(s.estado)).length])) as Record<Filtro, number>,
    [solicitudes],
  )

  const porEstado = useMemo(() => {
    const estados = FILTROS.find((f) => f.id === filtro)!.estados
    return solicitudes
      .filter((s) => estados.includes(s.estado))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [solicitudes, filtro])

  const filtradas = useMemo(
    () =>
      buscarSolicitudesPorEmpresa({
        items: porEstado,
        busqueda,
        nombreEmpresa: (item) => item.empresa.nombre,
      }),
    [porEstado, busqueda],
  )

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA))
  const paginaActual = Math.min(pagina, totalPaginas)
  const visibles = filtradas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA)
  const hayFiltros = filtro !== 'TODAS' || busqueda.trim() !== ''

  const limpiar = () => {
    setBusqueda('')
    setFiltro('TODAS')
    setPagina(1)
  }

  return (
    <section
      aria-labelledby="historial-solicitudes-titulo"
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="historial-solicitudes-titulo" className="flex items-center gap-1.5 text-[18px] font-semibold text-ink-900">
            Historial de solicitudes
            <AyudaInfo tema="Estados de las solicitudes" texto={AYUDA_SOLICITUDES.filtros} />
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-500">
            {filtradas.length} {filtradas.length === 1 ? 'resultado' : 'resultados'}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
          <input
            id="buscar-historial-solicitudes"
            type="search"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value)
              setPagina(1)
            }}
            placeholder="Buscar por empresa"
            aria-label="Buscar en el historial por empresa"
            className="min-h-10 w-full rounded-lg border border-line bg-card pl-9 pr-3 text-[13.5px] text-ink-900 placeholder:text-ink-500 focus-visible:border-navy-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/30"
          />
        </div>
      </div>

      <div
        role="group"
        aria-label="Filtrar historial por estado"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&>*]:shrink-0"
      >
        {FILTROS.map((f) => {
          const activo = filtro === f.id
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={activo}
              onClick={() => {
                setFiltro(f.id)
                setPagina(1)
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 ${
                activo ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700 hover:border-ink-500'
              }`}
            >
              {PUNTO_FILTRO[f.id] && (
                <span aria-hidden="true" className={`size-1.5 rounded-full ${activo ? 'bg-white' : PUNTO_FILTRO[f.id]}`} />
              )}
              {f.etiqueta}
              <span
                aria-hidden="true"
                className={`num rounded-full px-1.5 text-[11px] ${activo ? 'bg-white/20 text-white' : 'bg-surface text-ink-500'}`}
              >
                {conteo[f.id]}
              </span>
            </button>
          )
        })}
      </div>

      {filtradas.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-5 py-8 text-center">
          <p className="text-[13.5px] font-semibold text-ink-900">
            {solicitudes.length === 0
              ? 'No tienes solicitudes en tu historial.'
              : 'Ninguna solicitud coincide con los filtros aplicados.'}
          </p>
          {solicitudes.length > 0 && hayFiltros && (
            <button
              type="button"
              className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-navy-700 hover:bg-surface"
              onClick={limpiar}
            >
              <X className="size-4" aria-hidden="true" />
              Limpiar filtros
            </button>
          )}
        </div>
      ) : (
        <>
        <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line sm:hidden">
          {visibles.map((solicitud) => {
            const tono = ESTADO_TONO[solicitud.estado]
            return (
              <li key={solicitud.id}>
                <button
                  type="button"
                  onClick={() => onVerDetalle(solicitud)}
                  aria-label={`Ver detalle de la solicitud de ${solicitud.empresa.nombre}`}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-surface/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy-500/40"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-ink-900">{solicitud.empresa.nombre}</span>
                    <span className="block truncate text-[12.5px] text-ink-500">
                      {solicitud.servicio.nombre ?? '—'} · <span className="num">{formatFecha(solicitud.fechaPreferida)}</span>
                    </span>
                    <span className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${ESTADO_PILL[tono]}`}>
                      <span aria-hidden="true" className={`size-1.5 rounded-full ${ESTADO_PUNTO[tono]}`} />
                      {ESTADO_LABEL[solicitud.estado]}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-ink-500" aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
        <div className="hidden overflow-x-auto rounded-xl border border-line sm:block">
          <table className="w-full border-collapse text-[13.5px]">
            <thead className="bg-surface">
              <tr className="text-left text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">
                <th scope="col" className="px-4 py-2.5">Empresa y servicio</th>
                <th scope="col" className="hidden px-2 py-2.5 md:table-cell">Enviada</th>
                <th scope="col" className="px-2 py-2.5">Fecha de la cita</th>
                <th scope="col" className="px-2 py-2.5">Estado</th>
                <th scope="col" className="px-4 py-2.5 text-right"><span className="sr-only">Detalle</span></th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((solicitud) => {
                const tono = ESTADO_TONO[solicitud.estado]
                return (
                  <tr key={solicitud.id} className="border-t border-line hover:bg-surface/60 focus-within:bg-surface/60">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold leading-snug text-ink-900">{solicitud.empresa.nombre}</p>
                      <p className="text-[12.5px] text-ink-500">{solicitud.servicio.nombre ?? '—'}</p>
                    </td>
                    <td className="num hidden whitespace-nowrap px-2 py-2.5 text-ink-700 md:table-cell">
                      {formatFecha(solicitud.createdAt.slice(0, 10))}
                    </td>
                    <td className="num whitespace-nowrap px-2 py-2.5 text-ink-900">
                      {formatFecha(solicitud.fechaPreferida)}
                      <span className="hidden text-ink-500 sm:inline"> · {solicitud.horaPreferida}</span>
                    </td>
                    <td className="px-2 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${ESTADO_PILL[tono]}`}>
                        <span aria-hidden="true" className={`size-1.5 rounded-full ${ESTADO_PUNTO[tono]}`} />
                        {ESTADO_LABEL[solicitud.estado]}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onVerDetalle(solicitud)}
                        aria-label={`Ver detalle de la solicitud de ${solicitud.empresa.nombre}`}
                        className="inline-flex min-h-10 items-center gap-0.5 whitespace-nowrap rounded-lg px-2 text-[13px] font-semibold text-navy-700 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
                      >
                        <span className="hidden sm:inline">Ver detalle</span>
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      <Pagination
        paginaActual={paginaActual}
        totalPaginas={totalPaginas}
        onChange={setPagina}
        ariaLabel="Páginas del historial de solicitudes"
      />
    </section>
  )
}
