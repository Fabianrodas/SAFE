import { useMemo, useState } from 'react'
import { Inbox, Search } from 'lucide-react'
import { Pagination } from '@/portal/components/Pagination'
import { buscarSolicitudesPorEmpresa } from '@/portal/colaborador/calculo'
import type { CollaboratorRequest } from './request-mapping'
import { SolicitudPendienteCard } from './SolicitudPendienteCard'

const POR_PAGINA = 3

export function SolicitudesPendientesPanel({
  solicitudes,
  onVerDetalle,
  onAceptar,
  onRechazar,
}: {
  solicitudes: CollaboratorRequest[]
  onVerDetalle: (solicitud: CollaboratorRequest) => void
  onAceptar?: (solicitud: CollaboratorRequest) => void
  onRechazar?: (solicitud: CollaboratorRequest) => void
}) {
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)

  const pendientes = useMemo(
    () =>
      solicitudes
        .filter((s) => s.estado === 'ENVIADA')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [solicitudes],
  )

  const filtradas = useMemo(
    () =>
      buscarSolicitudesPorEmpresa({
        items: pendientes,
        busqueda,
        nombreEmpresa: (item) => item.empresa.nombre,
      }),
    [pendientes, busqueda],
  )

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA))
  const paginaActual = Math.min(pagina, totalPaginas)
  const visibles = filtradas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA)

  return (
    <section aria-labelledby="solicitudes-pendientes-titulo" className="flex min-w-0 flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="solicitudes-pendientes-titulo" className="flex items-center gap-2 text-[18px] font-semibold text-ink-900">
          Solicitudes pendientes
          <span
            aria-label={`${filtradas.length} solicitudes pendientes en total`}
            className="num rounded-full bg-amber-brand/15 px-2 py-0.5 text-[12px] font-bold text-amber-deep dark:text-amber-brand"
          >
            {filtradas.length}
          </span>
        </h2>
        {pendientes.length > POR_PAGINA && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
            <input
              id="buscar-solicitudes-pendientes"
              type="search"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value)
                setPagina(1)
              }}
              placeholder="Buscar por empresa"
              aria-label="Buscar por empresa"
              className="min-h-10 w-full rounded-lg border border-line bg-card pl-9 pr-3 text-[13.5px] text-ink-900 placeholder:text-ink-500 focus-visible:border-navy-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/30"
            />
          </div>
        )}
      </div>

      {filtradas.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-card px-5 py-10 text-center">
          <span aria-hidden="true" className="mb-3 grid size-11 place-items-center rounded-full bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand">
            <Inbox className="size-5" />
          </span>
          <p className="text-[14px] font-semibold text-ink-900">
            {pendientes.length === 0
              ? 'No tienes solicitudes pendientes.'
              : 'No encontramos solicitudes pendientes para esa búsqueda.'}
          </p>
          {pendientes.length === 0 ? (
            <p className="mt-1 text-[13px] text-ink-500">Estás al día. Las nuevas solicitudes aparecerán aquí.</p>
          ) : (
            <button
              type="button"
              className="mt-3 min-h-10 rounded-lg px-3 text-[13px] font-semibold text-navy-700 hover:bg-surface dark:text-navy-100"
              onClick={() => {
                setBusqueda('')
                setPagina(1)
              }}
            >
              Limpiar búsqueda
            </button>
          )}
        </div>
      ) : (
        <div className="stagger-children flex flex-col gap-3">
          {visibles.map((solicitud) => (
            <SolicitudPendienteCard
              key={solicitud.id}
              solicitud={solicitud}
              onVerDetalle={() => onVerDetalle(solicitud)}
              onAceptar={onAceptar ? () => onAceptar(solicitud) : undefined}
              onRechazar={onRechazar ? () => onRechazar(solicitud) : undefined}
            />
          ))}
        </div>
      )}

      <Pagination
        paginaActual={paginaActual}
        totalPaginas={totalPaginas}
        onChange={setPagina}
        ariaLabel="Páginas de solicitudes pendientes"
      />
    </section>
  )
}
