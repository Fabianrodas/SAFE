import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { updateAccount } from '@/api/public'
import { EditarCuentaScreen } from './EditarCuentaScreen'

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  setCompany: vi.fn(),
  role: 'EMPRESA' as 'EMPRESA' | 'COLABORADOR',
}))

vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
      user: {
      userId: 'tour-user', role: mocks.role, nombres: 'Ana', apellidos: 'Demo',
      correo: 'ana@example.ec', telefono: '0990000000', pais: 'Ecuador', ciudad: 'Quito',
      iniciales: 'AD', mfaHabilitado: false,
    },
    updateUser: mocks.updateUser,
    logout: vi.fn(),
  }),
}))

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({
    isReadOnlyTour: true,
    empresas: [],
    empresaActiva: { id: 'tour-company', nombre: 'Empresa de muestra', iniciales: 'EM', ruc: '1792146739001' },
    setEmpresaActiva: mocks.setCompany,
  }),
}))

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  updateAccount: vi.fn(),
}))

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/app/configuracion/cuenta']}>
      <Routes>
        <Route path="/app/configuracion/cuenta" element={<EditarCuentaScreen />} />
        <Route path="/app/configuracion" element={<p>Configuración</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('EditarCuentaScreen en modo Tour', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('edita los datos personales en la vista de muestra sin cambiar la cuenta real', () => {
    renderScreen()
    fireEvent.change(screen.getByLabelText('Nombres'), { target: { value: 'Beatriz' } })
    fireEvent.change(screen.getByLabelText('Apellidos'), { target: { value: 'Quiroz' } })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'beatriz@example.ec' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(mocks.updateUser).toHaveBeenCalledWith({
      nombres: 'Beatriz', apellidos: 'Quiroz', correo: 'beatriz@example.ec',
    })
    expect(updateAccount).not.toHaveBeenCalled()
    expect(screen.getByText('Configuración')).toBeInTheDocument()
  })

  it('usa una descripción propia para Colaborador y no menciona seleccionar empresa', () => {
    mocks.role = 'COLABORADOR'
    renderScreen()

    expect(screen.getByText('Actualiza tus datos personales y de acceso a SAFE.')).toBeInTheDocument()
    expect(screen.queryByText(/elige con qué empresa/i)).not.toBeInTheDocument()
  })
})
