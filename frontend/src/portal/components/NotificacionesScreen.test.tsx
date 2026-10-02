import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NotificacionesScreen } from './NotificacionesScreen'

const notification = vi.hoisted(() => ({
  onSelect: vi.fn(),
}))

vi.mock('./useTopbarItems', () => ({
  useNotificationItems: () => ({
    items: [{
      id: 'notice-1',
      titulo: 'Vence pronto: IVA',
      mensaje: 'Vence el 29/09/2026.',
      fecha: '29 sep 2026',
      tono: 'atencion',
      onSelect: notification.onSelect,
    }],
    isLoading: false,
    error: null,
    reload: vi.fn(),
  }),
}))

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

describe('NotificacionesScreen', () => {
  it('persists the read action when selecting an unread notification', () => {
    render(<NotificacionesScreen />)
    fireEvent.click(screen.getByRole('button', { name: /Marcar como leída/ }))
    expect(notification.onSelect).toHaveBeenCalledOnce()
  })
})
