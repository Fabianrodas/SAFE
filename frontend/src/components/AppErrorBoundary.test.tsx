import { fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorBoundary } from './AppErrorBoundary'

function Rota(): never {
  throw new Error('detalle interno con datos sensibles')
}

describe('AppErrorBoundary', () => {
  beforeEach(() => {
    // React registra el error de render en consola; aquí es esperado.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('muestra una pantalla recuperable sin filtrar el detalle del error', () => {
    render(
      <MemoryRouter>
        <AppErrorBoundary><Rota /></AppErrorBoundary>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Algo salió mal' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recargar la página' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/')
    expect(screen.queryByText(/datos sensibles/)).not.toBeInTheDocument()
  })

  it('se recupera al navegar a otra ruta', () => {
    render(
      <MemoryRouter initialEntries={['/rota']}>
        <AppErrorBoundary>
          <Routes>
            <Route path="/rota" element={<Rota />} />
            <Route path="/" element={<p>Portada</p>} />
          </Routes>
        </AppErrorBoundary>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('link', { name: 'Ir al inicio' }))
    expect(screen.getByText('Portada')).toBeInTheDocument()
  })

  it('no interfiere cuando no hay errores', () => {
    render(
      <MemoryRouter>
        <AppErrorBoundary><Link to="/">Contenido normal</Link></AppErrorBoundary>
      </MemoryRouter>,
    )
    expect(screen.getByText('Contenido normal')).toBeInTheDocument()
  })
})
