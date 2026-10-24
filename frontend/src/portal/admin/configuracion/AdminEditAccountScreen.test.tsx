import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminEditAccountScreen } from './AdminEditAccountScreen'

const mocks = vi.hoisted(() => ({
  user: {
    role: 'ADMIN' as const,
    nombres: 'Emilio',
    apellidos: 'Pino',
    correo: 'admin@safe-demo.ec',
    telefono: '',
    pais: '',
    ciudad: '',
  },
  updateAccount: vi.fn(),
  updateUser: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('@/api/public', () => ({ updateAccount: mocks.updateAccount }))
vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user, updateUser: mocks.updateUser, logout: mocks.logout }),
}))
vi.mock('@/portal/admin/data/AdminDataContext', () => ({
  useAdminData: () => ({ data: { admin: { nombres: 'Demo', apellidos: 'Admin', correo: 'demo@safe.ec' } } }),
}))

function Location() {
  const location = useLocation()
  return <output aria-label="ruta actual">{location.pathname}</output>
}

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/app/configuracion/cuenta']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/app/configuracion/cuenta" element={<AdminEditAccountScreen />} />
        <Route path="*" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AdminEditAccountScreen', () => {
  beforeEach(() => {
    mocks.updateAccount.mockReset()
    mocks.updateUser.mockReset()
    mocks.logout.mockReset().mockResolvedValue(undefined)
    mocks.updateAccount.mockResolvedValue({
      user_id: 'admin-id', nombres: 'Emilio', apellidos: 'Pino', email: 'admin@safe-demo.ec',
      email_verified: true, telefono: '0999999999', pais: 'Ecuador', ciudad: 'Quito', mfa_enabled: true,
    })
  })

  it('inicia con los datos de la sesión, no con los datos administrativos de demostración', () => {
    renderScreen()
    expect(screen.getByLabelText('Nombres')).toHaveValue('Emilio')
    expect(screen.getByLabelText('Apellidos')).toHaveValue('Pino')
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('admin@safe-demo.ec')
  })

  it('valida campos y correo antes de llamar al API', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.clear(screen.getByLabelText('Nombres'))
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Completa nombres, apellidos y un correo válido.')
    expect(mocks.updateAccount).not.toHaveBeenCalled()
  })

  it('exige la contraseña actual al cambiar correo y envía cambios válidos al API', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.clear(screen.getByLabelText('Correo electrónico'))
    await user.type(screen.getByLabelText('Correo electrónico'), 'nuevo@safe.ec')
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Confirma tu contraseña actual para cambiar el correo.')
    expect(mocks.updateAccount).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/contraseña actual/i), 'clave-actual')
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))
    await waitFor(() => expect(mocks.updateAccount).toHaveBeenCalledWith({
      nombres: 'Emilio', apellidos: 'Pino', email: 'nuevo@safe.ec', password: 'clave-actual',
    }))
    expect(mocks.updateUser).toHaveBeenCalledWith({
      nombres: 'Emilio', apellidos: 'Pino', correo: 'admin@safe-demo.ec', telefono: '0999999999', pais: 'Ecuador', ciudad: 'Quito',
    })
    expect(screen.getByLabelText('ruta actual')).toHaveTextContent('/app/configuracion')
  })

  it('cierra sesión al cambiar a un correo pendiente de verificación', async () => {
    mocks.updateAccount.mockResolvedValueOnce({
      user_id: 'admin-id', nombres: 'Emilio', apellidos: 'Pino', email: 'nuevo@safe.ec',
      email_verified: false, telefono: '', pais: '', ciudad: '', mfa_enabled: true,
    })
    const user = userEvent.setup()
    renderScreen()
    await user.clear(screen.getByLabelText('Correo electrónico'))
    await user.type(screen.getByLabelText('Correo electrónico'), 'nuevo@safe.ec')
    await user.type(screen.getByLabelText(/contraseña actual/i), 'clave-actual')
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce())
    expect(screen.getByLabelText('ruta actual')).toHaveTextContent('/login')
  })

  it('muestra los errores del servidor y permite volver a guardar', async () => {
    mocks.updateAccount.mockRejectedValueOnce(new Error('No pudimos guardar los cambios.'))
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar los cambios.')
    expect(screen.getByLabelText('Nombres')).toBeEnabled()
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))
    await waitFor(() => expect(mocks.updateAccount).toHaveBeenCalledTimes(2))
  })
})
