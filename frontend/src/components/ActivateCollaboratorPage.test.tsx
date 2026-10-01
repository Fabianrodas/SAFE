import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ActivateCollaboratorPage } from './ActivateCollaboratorPage'

const TOKEN = 'opaque-activation-token-value-with-enough-length'
const PASSWORD = 'Reloj-Menta-Cafe-382!'

function mount(onActivate = vi.fn().mockResolvedValue(undefined)) {
  render(
    <MemoryRouter initialEntries={[`/activate-account#token=${TOKEN}`]}>
      <Routes>
        <Route
          path="/activate-account"
          element={<ActivateCollaboratorPage onActivate={onActivate} onIrLogin={vi.fn()} />}
        />
      </Routes>
    </MemoryRouter>,
  )
  return onActivate
}

describe('ActivateCollaboratorPage', () => {
  it('sets a password, consumes the token and reports success', async () => {
    const user = userEvent.setup()
    const onActivate = mount()
    await user.type(screen.getByLabelText('Nueva contraseña'), PASSWORD)
    await user.type(screen.getByLabelText('Confirma la contraseña'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Activar cuenta' }))

    await waitFor(() => expect(onActivate).toHaveBeenCalledWith(TOKEN, PASSWORD))
    expect(await screen.findByRole('heading', { name: 'Tu cuenta está activa' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(TOKEN)
  })

  it('does not submit mismatched passwords', async () => {
    const user = userEvent.setup()
    const onActivate = mount()
    await user.type(screen.getByLabelText('Nueva contraseña'), PASSWORD)
    await user.type(screen.getByLabelText('Confirma la contraseña'), 'Reloj-Menta-Cafe-383!')
    await user.click(screen.getByRole('button', { name: 'Activar cuenta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('no coinciden')
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('shows a recoverable error when the activation link expired', async () => {
    const user = userEvent.setup()
    const onActivate = vi.fn().mockRejectedValue(new Error('El enlace venció.'))
    mount(onActivate)
    await user.type(screen.getByLabelText('Nueva contraseña'), PASSWORD)
    await user.type(screen.getByLabelText('Confirma la contraseña'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Activar cuenta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El enlace venció.')
    expect(screen.getByRole('button', { name: 'Activar cuenta' })).toBeEnabled()
  })

  it('does not submit when the link has no token', async () => {
    const user = userEvent.setup()
    const onActivate = vi.fn()
    render(
      <MemoryRouter initialEntries={['/activate-account']}>
        <ActivateCollaboratorPage onActivate={onActivate} onIrLogin={vi.fn()} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('no es válido')
    expect(screen.getByRole('button', { name: 'Activar cuenta' })).toBeDisabled()
    fireEvent.submit(screen.getByRole('button', { name: 'Activar cuenta' }).closest('form')!)
    expect(onActivate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('link', { name: 'Inicia sesión' }))
  })
})
