import { useMemo, useState, type ReactNode } from 'react'
import { Pagination } from '@/portal/components/Pagination'
import { AdminEmptyState } from '@/portal/admin/components/ui/AdminEmptyState'

export interface AdminTableColumn<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  className?: string
}

export function AdminDataTable<T>({ rows, columns, pageSize = 6, rowKey, emptyTitle, emptyDescription, caption = 'Resultados administrativos', renderActions, actionsLabel = 'Acciones', itemLabel }: { rows: T[]; columns: AdminTableColumn<T>[]; pageSize?: number; rowKey: (row: T) => string; emptyTitle?: string; emptyDescription?: string; caption?: string; renderActions?: (row: T) => ReactNode; actionsLabel?: string; itemLabel?: string }) {
  const accessibleActionsLabel = actionsLabel.trim() || 'Acciones'
  // La página se reinicia cuando cambia el conjunto de filas y se ajusta al total de páginas.
  const rowIdentity = rows.map(rowKey).join('|')
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const [pageState, setPageState] = useState({ page: 1, rowIdentity })
  if (pageState.rowIdentity !== rowIdentity) setPageState({ page: 1, rowIdentity })
  else if (pageState.page > pageCount) setPageState({ page: pageCount, rowIdentity })
  const page = pageState.rowIdentity === rowIdentity ? Math.min(pageState.page, pageCount) : 1
  const setPage = (next: number) => setPageState({ page: next, rowIdentity })
  const visibleRows = useMemo(() => rows.slice((page - 1) * pageSize, page * pageSize), [page, pageSize, rows])

  if (!rows.length) return <AdminEmptyState title={emptyTitle} description={emptyDescription} />

  const from = rows.length ? (page - 1) * pageSize + 1 : 0
  const to = Math.min(page * pageSize, rows.length)

  return <div className="admin-table-shell"><div className="admin-table-scroll"><table className="admin-data-table"><caption className="sr-only">{caption}</caption><thead><tr>{columns.map((column) => <th key={column.id} scope="col" className={column.className}>{column.header}</th>)}{renderActions ? <th scope="col" className="admin-table-actions-heading">{accessibleActionsLabel}</th> : null}</tr></thead><tbody>{visibleRows.map((row) => <tr key={rowKey(row)}>{columns.map((column) => <td key={column.id} className={column.className}>{column.cell(row)}</td>)}{renderActions ? <td className="admin-table-actions"><div className="admin-table-actions__group">{renderActions(row)}</div></td> : null}</tr>)}</tbody></table></div><div className="admin-table-pagination admin-table-pagination-summary">{itemLabel ? <p className="admin-table-count">Mostrando {from} a {to} de {rows.length} {itemLabel}</p> : null}<Pagination paginaActual={page} totalPaginas={pageCount} onChange={setPage} ariaLabel="Paginación de resultados administrativos" /></div></div>
}
