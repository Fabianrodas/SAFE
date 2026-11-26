import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { Pagination } from '@/portal/components/Pagination'
import { AdminEmptyState } from '@/portal/admin/components/ui/AdminEmptyState'
import { ordenarFilas } from '@/portal/viz/charts/logica-b'

export interface AdminTableColumn<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  className?: string
  /** Si existe, el encabezado ordena la tabla por este valor. */
  sortValue?: (row: T) => string | number | null
}

type Orden = { columna: string; direccion: 'asc' | 'desc' }

export function AdminDataTable<T>({ rows, columns, pageSize = 6, rowKey, emptyTitle, emptyDescription, emptyAction, filtered = false, caption = 'Resultados administrativos', renderActions, actionsLabel = 'Acciones', itemLabel }: { rows: T[]; columns: AdminTableColumn<T>[]; pageSize?: number; rowKey: (row: T) => string; emptyTitle?: string; emptyDescription?: string; emptyAction?: ReactNode; filtered?: boolean; caption?: string; renderActions?: (row: T) => ReactNode; actionsLabel?: string; itemLabel?: string }) {
  const accessibleActionsLabel = actionsLabel.trim() || 'Acciones'
  const [orden, setOrden] = useState<Orden | null>(null)
  const sorted = useMemo(() => {
    const columna = orden ? columns.find((column) => column.id === orden.columna) : undefined
    return columna?.sortValue && orden ? ordenarFilas(rows, { id: columna.id, titulo: columna.header, render: columna.cell, valorOrden: columna.sortValue }, orden.direccion) : rows
  }, [columns, orden, rows])

  // La página se reinicia cuando cambia el conjunto de filas o su orden, y se ajusta al total de páginas.
  const rowIdentity = sorted.map(rowKey).join('|')
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const [pageState, setPageState] = useState({ page: 1, rowIdentity })
  if (pageState.rowIdentity !== rowIdentity) setPageState({ page: 1, rowIdentity })
  else if (pageState.page > pageCount) setPageState({ page: pageCount, rowIdentity })
  const page = pageState.rowIdentity === rowIdentity ? Math.min(pageState.page, pageCount) : 1
  const setPage = (next: number) => setPageState({ page: next, rowIdentity })
  const visibleRows = useMemo(() => sorted.slice((page - 1) * pageSize, page * pageSize), [page, pageSize, sorted])

  if (!rows.length) {
    return <AdminEmptyState variant={filtered ? 'filtros' : 'vacio'} title={emptyTitle} description={emptyDescription} action={emptyAction} />
  }

  const from = (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, sorted.length)
  const cambiarOrden = (id: string) =>
    setOrden((actual) => (actual?.columna === id ? { columna: id, direccion: actual.direccion === 'asc' ? 'desc' : 'asc' } : { columna: id, direccion: 'asc' }))

  return (
    <div className="admin-table-shell">
      <div className="admin-table-scroll">
        <table className="admin-data-table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) => {
                const activa = orden?.columna === column.id
                const Icono = !activa ? ArrowUpDown : orden.direccion === 'asc' ? ArrowUp : ArrowDown
                return (
                  <th
                    key={column.id}
                    scope="col"
                    className={column.className}
                    aria-sort={activa ? (orden.direccion === 'asc' ? 'ascending' : 'descending') : column.sortValue ? 'none' : undefined}
                  >
                    {column.sortValue ? (
                      <button type="button" className={activa ? 'admin-sort is-active' : 'admin-sort'} onClick={() => cambiarOrden(column.id)}>
                        {column.header}
                        <Icono aria-hidden="true" size={13} />
                      </button>
                    ) : column.header}
                  </th>
                )
              })}
              {renderActions ? <th scope="col" className="admin-table-actions-heading">{accessibleActionsLabel}</th> : null}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column) => <td key={column.id} className={column.className}>{column.cell(row)}</td>)}
                {renderActions ? <td className="admin-table-actions"><div className="admin-table-actions__group">{renderActions(row)}</div></td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="admin-table-pagination admin-table-pagination-summary">
        {itemLabel ? <p className="admin-table-count">Mostrando {from} a {to} de {sorted.length} {itemLabel}</p> : null}
        <Pagination paginaActual={page} totalPaginas={pageCount} onChange={setPage} ariaLabel="Paginación de resultados administrativos" />
      </div>
    </div>
  )
}
