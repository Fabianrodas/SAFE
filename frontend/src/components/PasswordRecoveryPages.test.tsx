import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ForgotPasswordPage } from './ForgotPasswordPage'
import { ResetPasswordPage } from './ResetPasswordPage'

describe('Password recovery pages', () => {
  it('sends forgot requests and shows the same confirmation message', async () => {
    const user = userEvent.setup()
    const onSolicitar = vi.fn().mockResolvedValue(undefined)
    render(
      <ForgotPasswordPage onVolver={vi.fn()} onSolicitar={onSolicitar} />,
    )
    await user.type(document.querySelector<HTMLInputElement>('#recovery-email')!, 'ana@example.org')
    await user.click(screen.getByRole('button', { name: /Enviar enlace/ }))
    expect(await screen.findByRole('heading', { name: 'Revisa tu correo' })).toBeVisible()
    expect(onSolicitar).toHaveBeenCalledWith('ana@example.org')
  })

  it('offers the local recovery link without changing the generic confirmation', async () => {
    const user = userEvent.setup()
    const onSolicitar = vi.fn().mockResolvedValue(undefined)
    const onAbrirCorreoLocal = vi.fn().mockResolvedValue(undefined)
    render(
      <ForgotPasswordPage
        onVolver={vi.fn()}
        onSolicitar={onSolicitar}
        onAbrirCorreoLocal={onAbrirCorreoLocal}
      />,
    )
    await user.type(document.querySelector<HTMLInputElement>('#recovery-email')!, 'ana@example.org')
    await user.click(screen.getByRole('button', { name: /Enviar enlace/ }))
    await user.click(await screen.findByRole('button', { name: 'Abrir enlace del buzón local' }))

    expect(onAbrirCorreoLocal).toHaveBeenCalledWith('ana@example.org')
    expect(screen.getByText(/no se envía correo externo/i)).toBeVisible()
  })

  it('resets with the single-use token from the URL', async () => {
    const user = userEvent.setup()
    const onRestablecer = vi.fn().mockResolvedValue(undefined)
    render(
      <MemoryRouter initialEntries={['/reset-password?token=opaque-reset-token-value']}>
        <Routes>
          <Route
            path="/reset-password"
            element={<ResetPasswordPage onRestablecer={onRestablecer} onIrLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    )
    await user.type(screen.getByLabelText('Nueva contraseña'), 'AnotherSecurePassword456!')
    await user.type(screen.getByLabelText('Confirma la contraseña'), 'AnotherSecurePassword456!')
    await user.click(screen.getByRole('button', { name: 'Actualizar contraseña' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Ya puedes iniciar sesión')
    expect(onRestablecer).toHaveBeenCalledWith('opaque-reset-token-value', 'AnotherSecurePassword456!')
  })

  it('shows mismatch before sending a reset request', async () => {
    const onRestablecer = vi.fn()
    render(
      <MemoryRouter initialEntries={['/reset-password?token=opaque-reset-token-value']}>
        <Routes>
          <Route
            path="/reset-password"
            element={<ResetPasswordPage onRestablecer={onRestablecer} onIrLogin={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'SecurePassword123!' } })
    fireEvent.change(screen.getByLabelText('Confirma la contraseña'), { target: { value: 'DifferentPassword123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('no coinciden'))
    expect(onRestablecer).not.toHaveBeenCalled()
  })
})
