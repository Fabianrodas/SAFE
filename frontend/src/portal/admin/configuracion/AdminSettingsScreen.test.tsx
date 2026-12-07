import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { changePassword, getAccountPreferences, updateAccountPreferences, type UserPreferences } from '@/api/public'
import { AdminSettingsScreen } from './AdminSettingsScreen'

const mocks = vi.hoisted(() => ({
  user: {
    userId: 'admin-1', role: 'ADMIN' as const, nombres: 'Ada', apellidos: 'Lovelace',
    correo: 'ada@example.org', telefono: '', pais: '', ciudad: '', iniciales: 'AL', mfaHabilitado: false,
  },
  logout: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, logout: mocks.logout }) }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false }, actualizarPreferencia: vi.fn() }),
}))
vi.mock('@/api/public', () => ({
  changePassword: vi.fn(), getAccountPreferences: vi.fn(), updateAccountPreferences: vi.fn(),
}))

const prefs = {
  notificaciones_internas: true,
  notificaciones_correo: true,
  recordatorios_tributarios: true,
  notificaciones_contacto: false,
  notificaciones_suscripcion: true,
  frecuencia_resumen: 'SEMANAL' as const,
  modo_guiado: false,
}

function Location() { return <output data-testid="location">{useLocation().pathname}{useLocation().search}</output> }
function renderSettings() {
  return render(<MemoryRouter initialEntries={['/app/admin/configuracion']}><Routes>
    <Route path="/app/admin/configuracion" element={<><AdminSettingsScreen /><Location /></>} />
    <Route path="/login" element={<Location />} />
  </Routes></MemoryRouter>)
}

describe('AdminSettingsScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user.mfaHabilitado = false
    vi.mocked(getAccountPreferences).mockResolvedValue(prefs)
    vi.mocked(updateAccountPreferences).mockResolvedValue(prefs)
    vi.mocked(changePassword).mockResolvedValue(undefined)
  })

  it('limita la cuenta ADMIN sin MFA al enrolamiento obligatorio', () => {
    renderSettings()
    expect(screen.getByRole('heading', { name: 'Protege tu cuenta administrativa' })).toBeInTheDocument()
    expect(screen.getByText('MFA es obligatorio para administradores')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar cuenta' })).not.toBeInTheDocument()
    expect(getAccountPreferences).not.toHaveBeenCalled()
  })

  it('muestra los datos del admin autenticado y carga preferencias personales desde API', async () => {
    mocks.user.mfaHabilitado = true
    renderSettings()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('Lovelace')).toBeInTheDocument()
    expect(screen.getByText('ada@example.org')).toBeInTheDocument()
    expect(await screen.findByRole('switch', { name: 'Notificaciones internas' })).toHaveAttribute('aria-checked', 'true')
    expect(getAccountPreferences).toHaveBeenCalledOnce()
    expect(screen.getByText('La campana muestra alertas de seguridad; avisos de postulaciones o incidencias todavía no se generan.')).toBeInTheDocument()
    expect(screen.getByText('El envío de avisos administrativos de postulaciones o incidencias por correo todavía no está disponible.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Notificaciones por correo' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'Modo guiado' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('combobox', { name: 'Frecuencia del resumen' })).toHaveValue('SEMANAL')
    // Un administrador no recibe recordatorios tributarios ni avisos de suscripción.
    expect(screen.queryByRole('switch', { name: 'Recordatorios tributarios' })).not.toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Secciones de configuración' })).toBeVisible()
  })

  it('guarda un cambio de preferencia y revierte si el servidor rechaza', async () => {
    mocks.user.mfaHabilitado = true
    vi.mocked(updateAccountPreferences).mockRejectedValueOnce(new Error('No se pudo guardar.'))
    renderSettings()
    const toggle = await screen.findByRole('switch', { name: 'Notificaciones internas' })
    fireEvent.click(toggle)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar.')
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(updateAccountPreferences).toHaveBeenCalledWith({ notificaciones_internas: false })
  })

  it('reintenta el PATCH rechazado con el mismo valor y confirma al guardar', async () => {
    mocks.user.mfaHabilitado = true
    vi.mocked(updateAccountPreferences)
      .mockRejectedValueOnce(new Error('No se pudo guardar.'))
      .mockResolvedValueOnce({ ...prefs, notificaciones_internas: false })
    renderSettings()
    fireEvent.click(await screen.findByRole('switch', { name: 'Notificaciones internas' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(updateAccountPreferences).toHaveBeenNthCalledWith(2, { notificaciones_internas: false }))
    expect(await screen.findByText('Preferencia guardada.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Notificaciones internas' })).toHaveAttribute('aria-checked', 'false')
  })

  it('restaura preferencias guardadas al desmontar y volver a montar la pantalla', async () => {
    mocks.user.mfaHabilitado = true
    let serverPreferences: UserPreferences = prefs
    vi.mocked(getAccountPreferences).mockImplementation(async () => serverPreferences)
    vi.mocked(updateAccountPreferences).mockImplementation(async (patch) => {
      serverPreferences = { ...serverPreferences, ...patch }
      return serverPreferences
    })
    const firstRender = renderSettings()
    fireEvent.click(await screen.findByRole('switch', { name: 'Notificaciones internas' }))
    await screen.findByText('Preferencia guardada.')
    expect(screen.getByRole('switch', { name: 'Notificaciones internas' })).toHaveAttribute('aria-checked', 'false')
    firstRender.unmount()
    renderSettings()
    expect(await screen.findByRole('switch', { name: 'Notificaciones internas' })).toHaveAttribute('aria-checked', 'false')
    expect(getAccountPreferences).toHaveBeenCalledTimes(2)
  })

  it('persiste la frecuencia seleccionada y refleja la respuesta del servidor', async () => {
    mocks.user.mfaHabilitado = true
    vi.mocked(updateAccountPreferences).mockResolvedValue({ ...prefs, frecuencia_resumen: 'MENSUAL' })
    renderSettings()
    const frequency = await screen.findByRole('combobox', { name: 'Frecuencia del resumen' })
    fireEvent.change(frequency, { target: { value: 'MENSUAL' } })
    await waitFor(() => expect(updateAccountPreferences).toHaveBeenCalledWith({ frecuencia_resumen: 'MENSUAL' }))
    await waitFor(() => expect(frequency).toHaveValue('MENSUAL'))
    expect(await screen.findByText('Preferencia guardada.')).toBeInTheDocument()
  })

  it('expone estado de carga mientras recupera preferencias', async () => {
    mocks.user.mfaHabilitado = true
    let resolvePreferences!: (value: typeof prefs) => void
    vi.mocked(getAccountPreferences).mockReturnValue(new Promise((resolve) => { resolvePreferences = resolve }))
    renderSettings()
    expect(screen.getByText('Cargando tus preferencias…')).toBeInTheDocument()
    await act(async () => { resolvePreferences(prefs) })
    expect(await screen.findByRole('switch', { name: 'Modo guiado' })).toBeInTheDocument()
  })

  it('permite reintentar la carga de preferencias', async () => {
    mocks.user.mfaHabilitado = true
    vi.mocked(getAccountPreferences).mockRejectedValueOnce(new Error('Servicio no disponible.'))
    renderSettings()
    expect(await screen.findByRole('alert')).toHaveTextContent('Servicio no disponible.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('switch', { name: 'Modo guiado' })).toBeInTheDocument()
    expect(getAccountPreferences).toHaveBeenCalledTimes(2)
  })

  it('cambia contraseña, cierra sesión y navega al login al completar', async () => {
    mocks.user.mfaHabilitado = true
    renderSettings()
    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'CurrentPass123!' } })
    fireEvent.change(screen.getByLabelText('Contraseña nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.change(screen.getByLabelText('Confirma contraseña nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    await waitFor(() => expect(changePassword).toHaveBeenCalledWith('CurrentPass123!', 'NewPassword123!'))
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledWith({ redirectTo: '/login?password_changed=1' }))
  })

  it('mantiene la sesión y muestra el error recuperable si falla el cambio de contraseña', async () => {
    mocks.user.mfaHabilitado = true
    vi.mocked(changePassword).mockRejectedValueOnce(new Error('Contraseña actual incorrecta.'))
    renderSettings()
    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'WrongPass123!' } })
    fireEvent.change(screen.getByLabelText('Contraseña nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.change(screen.getByLabelText('Confirma contraseña nueva'), { target: { value: 'NewPassword123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Contraseña actual incorrecta.')
    expect(mocks.logout).not.toHaveBeenCalled()
  })

  it('valida longitud mínima y confirmación antes de invocar el cambio de contraseña', async () => {
    mocks.user.mfaHabilitado = true
    renderSettings()
    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'CurrentPass123!' } })
    fireEvent.change(screen.getByLabelText('Contraseña nueva'), { target: { value: 'short' } })
    fireEvent.change(screen.getByLabelText('Confirma contraseña nueva'), { target: { value: 'different' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('La contraseña nueva debe tener al menos 12 caracteres.')
    const newPassword = screen.getByLabelText('Contraseña nueva')
    expect(newPassword).toHaveAttribute('aria-invalid', 'true')
    expect(newPassword).toHaveAttribute('aria-describedby', expect.stringContaining('pwd-validation'))
    expect(newPassword).toHaveFocus()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('no presenta controles editables de configuración global', () => {
    mocks.user.mfaHabilitado = true
    renderSettings()
    expect(screen.queryByRole('switch', { name: /Política de contraseñas|Recordatorios automáticos/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Editar información del sistema|Guardar cambios|Gestionar plantillas/ })).not.toBeInTheDocument()
  })
})
