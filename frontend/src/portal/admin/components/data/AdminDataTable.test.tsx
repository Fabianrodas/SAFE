import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AdminDataTable } from './AdminDataTable'

type Row = { id: string }
const rows = (n: number, prefix = 'r') => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}` }))
const columns = [{ id: 'id', header: 'ID', cell: (row: Row) => row.id }]

function Tabla({ data }: { data: Row[] }) {
  return <AdminDataTable rows={data} columns={columns} rowKey={(row) => row.id} pageSize={2} itemLabel="filas" />
}

describe('AdminDataTable paginación', () => {
  it('vuelve a la página 1 cuando cambian las filas', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Tabla data={rows(6)} />)
    await user.click(screen.getByRole('button', { name: 'Ir a la página 3' }))
    expect(screen.getByText('Mostrando 5 a 6 de 6 filas')).toBeInTheDocument()
    rerender(<Tabla data={rows(6, 'x')} />)
    expect(screen.getByText('Mostrando 1 a 2 de 6 filas')).toBeInTheDocument()
  })

  it('mantiene la página si las filas son las mismas aunque cambie la referencia', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Tabla data={rows(6)} />)
    await user.click(screen.getByRole('button', { name: 'Ir a la página 2' }))
    rerender(<Tabla data={rows(6)} />)
    expect(screen.getByText('Mostrando 3 a 4 de 6 filas')).toBeInTheDocument()
  })
})

describe('AdminDataTable orden y vacío', () => {
  type Fila = { id: string; monto: number }
  const columnas = [
    { id: 'id', header: 'ID', cell: (row: Fila) => row.id },
    { id: 'monto', header: 'Monto', cell: (row: Fila) => String(row.monto), sortValue: (row: Fila) => row.monto },
  ]
  const filas: Fila[] = [{ id: 'a', monto: 30 }, { id: 'b', monto: 10 }, { id: 'c', monto: 20 }]

  it('ordena por la columna al tocar su encabezado', async () => {
    const user = userEvent.setup()
    render(<AdminDataTable rows={filas} columns={columnas} rowKey={(row) => row.id} />)
    const montos = () => screen.getAllByRole('row').slice(1).map((fila) => fila.lastChild?.textContent)
    await user.click(screen.getByRole('button', { name: 'Monto' }))
    expect(montos()).toEqual(['10', '20', '30'])
    expect(screen.getByRole('columnheader', { name: 'Monto' })).toHaveAttribute('aria-sort', 'ascending')
    await user.click(screen.getByRole('button', { name: 'Monto' }))
    expect(montos()).toEqual(['30', '20', '10'])
  })

  it('distingue una tabla vacía de una sin resultados por filtros', () => {
    const { rerender } = render(<AdminDataTable rows={[]} columns={columnas} rowKey={(row) => row.id} />)
    expect(screen.getByText('Aún no hay registros')).toBeInTheDocument()
    rerender(<AdminDataTable rows={[]} columns={columnas} rowKey={(row) => row.id} filtered />)
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
  })
})
