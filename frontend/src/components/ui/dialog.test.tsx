import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from './dialog'

describe('Dialog', () => {
  it('no renderiza nada cerrado', () => {
    render(<Dialog open={false} onClose={vi.fn()} title="Título">contenido</Dialog>)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('expone un diálogo modal etiquetado por su título', () => {
    render(<Dialog open onClose={vi.fn()} title="Cancelar suscripción" className="max-w-[440px]">cuerpo</Dialog>)
    const dialog = screen.getByRole('dialog', { name: 'Cancelar suscripción' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveClass('max-w-[440px]', 'rounded-2xl', 'bg-card', 'p-5')
    expect(dialog).toHaveTextContent('cuerpo')
  })

  it('cierra con el botón Cerrar, con el fondo y con Escape', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { container } = render(<Dialog open onClose={onClose} title="T">cuerpo</Dialog>)
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await user.pointer({ keys: '[MouseLeft>]', target: container.querySelector('[aria-hidden="true"].absolute')! })
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
