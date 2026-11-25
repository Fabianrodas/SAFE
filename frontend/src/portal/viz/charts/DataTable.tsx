import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import type { DataTableProps } from '../types'
import { Pagination } from '@/portal/components/Pagination'
import { ordenarFilas } from './logica-b'

type Orden = { columna: string; direccion: 'asc' | 'desc' }

const ALINEAR = { inicio: 'text-left', fin: 'text-right', centro: 'text-center' } as const

export function DataTable<T>({ caption, columnas, filas, claveFila, ordenInicial, vacio, porPagina }: DataTableProps<T>) {
  const [orden, setOrden] = useState<Orden | null>(ordenInicial ?? null)
  const [pagina, setPagina] = useState(1)
  const ordenadas = useMemo(
    () => (orden ? ordenarFilas(filas, columnas.find((c) => c.id === orden.columna), orden.direccion) : filas),
    [filas, columnas, orden],
  )
  const totalPaginas = porPagina ? Math.max(1, Math.ceil(ordenadas.length / porPagina)) : 1
  const paginaActual = Math.min(pagina, totalPaginas)
  const visibles = porPagina ? ordenadas.slice((paginaActual - 1) * porPagina, paginaActual * porPagina) : ordenadas
  const cambiar = (id: string) =>
    setOrden((o) => (o?.columna === id ? { columna: id, direccion: o.direccion === 'asc' ? 'desc' : 'asc' } : { columna: id, direccion: 'desc' }))

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line bg-surface/60 text-ink-500">
            {columnas.map((c) => {
              const activa = orden?.columna === c.id
              const Icon = !activa ? ArrowUpDown : orden.direccion === 'asc' ? ArrowUp : ArrowDown
              return (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={activa ? (orden.direccion === 'asc' ? 'ascending' : 'descending') : c.valorOrden ? 'none' : undefined}
                  className={`px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide ${ALINEAR[c.alinear ?? 'inicio']}`}
                >
                  {c.valorOrden ? (
                    <button
                      type="button"
                      onClick={() => cambiar(c.id)}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-md px-1 -mx-1 transition-colors duration-[var(--dur-fast)] hover:text-ink-900 ${activa ? 'text-ink-900' : ''}`}
                    >
                      {c.titulo}
                      <Icon className={`h-3.5 w-3.5 ${activa ? '' : 'opacity-50'}`} aria-hidden="true" />
                    </button>
                  ) : c.titulo}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {visibles.length === 0 ? (
            <tr>
              <td colSpan={columnas.length} className="px-3 py-10 text-center text-ink-500">{vacio ?? 'Sin resultados.'}</td>
            </tr>
          ) : (
            visibles.map((fila) => (
              <tr key={claveFila(fila)} className="border-b border-line/60 transition-colors duration-[var(--dur-fast)] last:border-0 hover:bg-surface/60">
                {columnas.map((c) => (
                  <td key={c.id} className={`px-3.5 py-3 align-middle ${ALINEAR[c.alinear ?? 'inicio']}`}>{c.render(fila)}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {porPagina && ordenadas.length > porPagina && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 px-3.5 py-3">
          <p className="num text-[13px] text-ink-500">
            {(paginaActual - 1) * porPagina + 1}–{Math.min(paginaActual * porPagina, ordenadas.length)} de {ordenadas.length}
          </p>
          <Pagination paginaActual={paginaActual} totalPaginas={totalPaginas} onChange={setPagina} ariaLabel={`Páginas de ${caption.toLowerCase()}`} />
        </div>
      )}
    </div>
  )
}
