import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AlertsNotificationsScreen } from './AlertsNotificationsScreen'
import type { PanelItem } from './NotificationsPanel'

function Ubicacion() {
  const location = useLocation()
  return <p data-testid="ubicacion">{location.pathname}</p>
}

describe('AlertsNotificationsScreen', () => {
  it('activa la empresa del aviso antes de abrir su destino', async () => {
    let terminar: () => void = () => undefined
    const prepararApertura = vi.fn(() => new Promise<void>((resolve) => { terminar = resolve }))
    const item: PanelItem = {
      id: 'n1', titulo: 'Vence pronto: IVA', mensaje: 'Detalle', fecha: '5 dic', tono: 'neutro',
      destino: '/app/obligaciones/xyz', prepararApertura,
    }
    render(
      <MemoryRouter initialEntries={['/app/notificaciones']}>
        <Ubicacion />
        <Routes>
          <Route path="*" element={<AlertsNotificationsScreen titulo="Notificaciones" descripcion="" items={[item]} emptyMessage="Vacío" />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('link', { name: 'Abrir' }))
    await waitFor(() => expect(prepararApertura).toHaveBeenCalledOnce())
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/notificaciones')
    terminar()
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/app/obligaciones/xyz'))
  })
})
