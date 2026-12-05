import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SignupPage } from './SignupPage'

const { getCurrentLegalDocuments, registerAccount, verifyEmail } = vi.hoisted(() => ({
  getCurrentLegalDocuments: vi.fn(),
  registerAccount: vi.fn(),
  verifyEmail: vi.fn(),
}))

vi.mock('@/api/public', () => ({
  getCurrentLegalDocuments,
  registerAccount,
  verifyEmail,
}))

const legalDocuments = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    type: 'TERMINOS',
    title: 'Términos y Condiciones',
    version: '1.0',
    content: null,
    url: '/terminos',
    published_on: '2026-08-05',
    effective_from: '2026-08-05',
    effective_until: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    type: 'PRIVACIDAD',
    title: 'Política de Privacidad',
    version: '1.0',
    content: null,
    url: '/privacidad',
    published_on: '2026-08-05',
    effective_from: '2026-08-05',
    effective_until: null,
  },
]

describe('SignupPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserverMock {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    getCurrentLegalDocuments.mockResolvedValue(legalDocuments)
    registerAccount.mockResolvedValue({
      user_id: '20000000-0000-4000-8000-000000000001',
      email: 'ana@example.org',
      role: 'EMPRESA',
      email_verified: false,
    })
  })

  it('no ofrece un registro federado que aún no está configurado', () => {
    render(<SignupPage onIrLogin={vi.fn()} />)

    expect(screen.queryByRole('button', { name: /continuar con google/i })).not.toBeInTheDocument()
  })

  it('submits the complete registration and current legal document IDs', async () => {
    const user = userEvent.setup()
    render(
      <SignupPage
        onCrearCuenta={registerAccount}
        onIrLogin={vi.fn()}
        onIrTerminos={vi.fn()}
        onIrPrivacidad={vi.fn()}
      />,
    )

    await waitFor(() => expect(screen.getByRole('checkbox')).toBeEnabled())
    await user.type(screen.getByLabelText('Nombres'), 'Ana')
    await user.type(screen.getByLabelText('Apellidos'), 'Prueba')
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.org')
    await user.type(screen.getByLabelText('Contraseña'), 'CorrectHorseBattery123!')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await waitFor(() => expect(registerAccount).toHaveBeenCalledWith({
      nombres: 'Ana',
      apellidos: 'Prueba',
      correo: 'ana@example.org',
      password: 'CorrectHorseBattery123!',
      legal_document_ids: legalDocuments.map((document) => document.id),
    }))
    expect(await screen.findByRole('status')).toHaveTextContent('Cuenta creada')
  })

  it('shows a recoverable error when the email is already registered', async () => {
    registerAccount.mockRejectedValue(new Error('Este correo ya está registrado.'))
    render(
      <SignupPage
        onCrearCuenta={registerAccount}
        onIrLogin={vi.fn()}
        onIrTerminos={vi.fn()}
        onIrPrivacidad={vi.fn()}
      />,
    )
    await waitFor(() => expect(screen.getByRole('checkbox')).toBeEnabled())

    fireEvent.change(screen.getByLabelText('Nombres'), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('Apellidos'), { target: { value: 'Prueba' } })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'ana@example.org' },
    })
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'CorrectHorseBattery123!' },
    })
    await userEvent.setup().click(screen.getByRole('checkbox'))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Este correo ya está registrado.')
  })

  it('blocks registration if the legal documents cannot be loaded', async () => {
    getCurrentLegalDocuments.mockRejectedValue(new Error('No se pudieron cargar'))
    render(
      <SignupPage
        onCrearCuenta={registerAccount}
        onIrLogin={vi.fn()}
        onIrTerminos={vi.fn()}
        onIrPrivacidad={vi.fn()}
      />,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar')
    expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeDisabled()
  })

  it('verifies a deep link once and presents the completed state', async () => {
    verifyEmail.mockResolvedValue({ email_verified: true })
    const onComplete = vi.fn()
    render(
      <StrictMode>
        <SignupPage
          verificationToken="opaque-token"
          onVerifyEmail={verifyEmail}
          onVerificationComplete={onComplete}
          onIrLogin={vi.fn()}
        />
      </StrictMode>,
    )

    await waitFor(() => expect(verifyEmail).toHaveBeenCalledWith('opaque-token'))
    expect(verifyEmail).toHaveBeenCalledTimes(1)
    expect(onComplete).toHaveBeenCalledWith(true)
  })

  it('shows a clear error when a verification link is invalid', () => {
    render(<SignupPage verificationFailed onIrLogin={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('inválido, ya se usó o venció')
  })
})
