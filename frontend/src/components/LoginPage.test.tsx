import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiRequestError } from '@/api/public'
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

  it('no ofrece un ingreso federado que aún no está configurado', () => {
    render(<LoginPage onIngresar={vi.fn()} onRecuperar={vi.fn()} />)

    expect(screen.queryByRole('button', { name: /continuar con google/i })).not.toBeInTheDocument()
  })

  it('submits email, password and remember-me preference', async () => {
    const user = userEvent.setup()
    const onIngresar = vi.fn().mockResolvedValue(undefined)
    render(<LoginPage onIngresar={onIngresar} onRecuperar={vi.fn()} />)

    await user.type(document.querySelector<HTMLInputElement>('#login-email')!, 'ana@example.org')
    await user.type(document.querySelector<HTMLInputElement>('#login-password')!, 'CorrectHorseBattery123!')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    await waitFor(() =>
      expect(onIngresar).toHaveBeenCalledWith('ana@example.org', 'CorrectHorseBattery123!', true, undefined),
    )
  })

  it('confirms a changed password after returning to login', () => {
    render(<LoginPage passwordChanged onIngresar={vi.fn()} onRecuperar={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Tu contraseña se actualizó. Inicia sesión con tu nueva contraseña.',
    )
  })

  it('asks for a TOTP code after the server requires a second factor', async () => {
    const user = userEvent.setup()
    const onIngresar = vi
      .fn()
      .mockRejectedValueOnce(new ApiRequestError('Ingresa el código.', 'MFA_CODE_REQUIRED', 403))
      .mockResolvedValue(undefined)
    render(<LoginPage onIngresar={onIngresar} onRecuperar={vi.fn()} />)
    await user.type(document.querySelector<HTMLInputElement>('#login-email')!, 'ana@example.org')
    await user.type(document.querySelector<HTMLInputElement>('#login-password')!, 'CorrectHorseBattery123!')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByLabelText('Código de autenticación')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible()
    await user.type(document.querySelector<HTMLInputElement>('#login-mfa-code')!, '123456')
    await user.click(screen.getByRole('button', { name: 'Verificar e ingresar' }))
    await waitFor(() => expect(onIngresar).toHaveBeenLastCalledWith(
      'ana@example.org', 'CorrectHorseBattery123!', false, '123456',
    ))
  })

  it('shows a recoverable authentication error', async () => {
    const onIngresar = vi.fn().mockRejectedValue(new Error('Correo o contraseña incorrectos.'))
    render(<LoginPage onIngresar={onIngresar} onRecuperar={vi.fn()} />)
    fireEvent.change(document.querySelector<HTMLInputElement>('#login-email')!, {
      target: { value: 'ana@example.org' },
    })
    fireEvent.change(document.querySelector<HTMLInputElement>('#login-password')!, {
      target: { value: 'WrongPassword123!' },
    })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos.')
  })
})
