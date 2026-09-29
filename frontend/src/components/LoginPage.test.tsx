import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginPage } from './LoginPage'

describe('LoginPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserverMock {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })

  it('submits email, password and remember-me preference', async () => {
    const user = userEvent.setup()
    const onIngresar = vi.fn().mockResolvedValue(undefined)
    render(<LoginPage onIngresar={onIngresar} onRecuperar={vi.fn()} />)

    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.org')
    await user.type(document.querySelector<HTMLInputElement>('#login-password')!, 'CorrectHorseBattery123!')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    await waitFor(() =>
      expect(onIngresar).toHaveBeenCalledWith('ana@example.org', 'CorrectHorseBattery123!', true),
    )
  })

  it('shows a recoverable authentication error', async () => {
    const onIngresar = vi.fn().mockRejectedValue(new Error('Correo o contraseña incorrectos.'))
    render(<LoginPage onIngresar={onIngresar} onRecuperar={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'ana@example.org' },
    })
    fireEvent.change(document.querySelector<HTMLInputElement>('#login-password')!, {
      target: { value: 'WrongPassword123!' },
    })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos.')
  })
})
