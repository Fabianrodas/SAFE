import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { destinoInterno, NotificationsPanel, type PanelItem } from './NotificationsPanel'

function Ubicacion() {
  const location = useLocation()
  return <p data-testid="ubicacion">{location.pathname}</p>
}

function montar(items: PanelItem[], extra: Partial<Parameters<typeof NotificationsPanel>[0]> = {}) {
  const onNavigate = vi.fn()
  const onClose = vi.fn()
  render(
    <MemoryRouter initialEntries={['/app/dashboard']}>
      <Ubicacion />
      <Routes>
        <Route
          path="*"
          element={<NotificationsPanel title="Notificaciones" items={items} emptyMessage="Vacío" onClose={onClose} onNavigate={onNavigate} {...extra} />}
        />
      </Routes>
    </MemoryRouter>,
  )
  return { onNavigate, onClose }
}

const base: PanelItem = { id: 'n1', titulo: 'Tu solicitud fue aceptada', mensaje: 'Detalle', fecha: '5 dic', tono: 'atencion' }

describe('NotificationsPanel', () => {
  it('abrir un aviso sin leer lo marca como leído y navega a su destino', async () => {
    const onSelect = vi.fn()
    const { onClose } = montar([{ ...base, destino: '/app/marketplace/solicitudes/abc', onSelect }])
    fireEvent.click(screen.getByText('Tu solicitud fue aceptada'))
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/marketplace/solicitudes/abc'))
    expect(onSelect).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalled()
  })

  it('activa la empresa del aviso antes de navegar a su destino', async () => {
    const pasos: string[] = []
    let terminar: () => void = () => undefined
    const prepararApertura = vi.fn(() => new Promise<void>((resolve) => {
      pasos.push('preparar')
      terminar = () => { pasos.push('empresa activa'); resolve() }
    }))
    montar([{ ...base, destino: '/app/obligaciones/xyz', prepararApertura }])
    fireEvent.click(screen.getByText('Tu solicitud fue aceptada'))
    await waitFor(() => expect(prepararApertura).toHaveBeenCalledOnce())
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/dashboard')
    terminar()
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/obligaciones/xyz'))
    expect(pasos).toEqual(['preparar', 'empresa activa'])
  })

  it('si no se puede abrir el aviso, no lo marca como leído', async () => {
    const onSelect = vi.fn()
    const prepararApertura = vi.fn(() => Promise.reject(new Error('sin acceso')))
    montar([{ ...base, destino: '/app/obligaciones/xyz', onSelect, prepararApertura }])
    fireEvent.click(screen.getByText('Tu solicitud fue aceptada'))
    await waitFor(() => expect(prepararApertura).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/dashboard')
  })

  it('marcar como leída es una acción aparte y no navega', async () => {
    const onSelect = vi.fn()
    montar([{ ...base, destino: '/app/marketplace/solicitudes/abc', onSelect }])
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como leída: Tu solicitud fue aceptada' }))
    await waitFor(() => expect(onSelect).toHaveBeenCalledOnce())
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/dashboard')
  })

  it('un aviso ya leído sigue ofreciendo abrir su destino', async () => {
    montar([{ ...base, tono: 'neutro', destino: '/app/obligaciones/xyz' }])
    expect(screen.queryByRole('button', { name: /Marcar como leída/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Tu solicitud fue aceptada'))
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/obligaciones/xyz'))
  })

  it('sin destino interno lleva a la lista completa y ofrece cargar avisos anteriores', async () => {
    const onLoadMore = vi.fn()
    const { onNavigate } = montar([{ ...base, destino: 'https://externo.example/x' }], { onLoadMore })
    fireEvent.click(screen.getByText('Tu solicitud fue aceptada'))
    await waitFor(() => expect(onNavigate).toHaveBeenCalledOnce())
    fireEvent.click(screen.getByRole('button', { name: 'Cargar avisos anteriores' }))
    expect(onLoadMore).toHaveBeenCalledOnce()
  })

  it('solo acepta rutas internas del portal como destino', () => {
    expect(destinoInterno('/app/solicitudes/1')).toBe('/app/solicitudes/1')
    expect(destinoInterno('//evil.example')).toBeNull()
    expect(destinoInterno('https://evil.example')).toBeNull()
    expect(destinoInterno(undefined)).toBeNull()
  })
})
