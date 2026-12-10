import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiRequestError } from '@/api/public'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import type { AdminManagedCollaborator, AdminManagedCompany } from '@/api/public'
import { AdminUsersScreen } from './AdminUsersScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

const api = vi.hoisted(() => ({
  companies: vi.fn(),
  collaborators: vi.fn(),
  users: vi.fn(),
  applications: vi.fn(),
  applicationDetail: vi.fn(),
  reviewApplication: vi.fn(),
  resendActivation: vi.fn(),
  localActivation: vi.fn(),
  localNotice: vi.fn(),
  stepUp: vi.fn(),
  updateState: vi.fn(),
}))

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return {
    ...actual,
    getAdminManagedCompanies: api.companies,
    getAdminManagedCollaborators: api.collaborators,
    getAdminManagedUsers: api.users,
    getAdminApplications: api.applications,
    getAdminApplication: api.applicationDetail,
    reviewAdminApplication: api.reviewApplication,
    resendAdminApplicationActivation: api.resendActivation,
    getLocalEmailRoute: api.localActivation,
    getLocalProfessionalApplicationNotice: api.localNotice,
    stepUpAdminAuthorization: api.stepUp,
    updateAdminManagedUserState: api.updateState,
  }
})

const company = {
  id: 'company-1', usuario_id: 'owner-1', owner_nombres: 'Ada', owner_apellidos: 'Lovelace',
  owner_correo: 'ada@example.org', owner_estado: 'ACTIVO', owner_correo_verificado: true,
  owner_mfa_habilitado: true, actividad_economica: 'Consultoría', cluster: 'Servicios',
  estructura_societaria: 'SAS', tipo_contribuyente: 'General', ruc: '1790000000001',
  razon_social: 'Analytical Engines SA', nombre_comercial: 'Analytical Engines',
  correo_empresarial: 'contacto@example.org', telefono_empresarial: null, direccion: null,
  ciudad: 'Quito', provincia: 'Pichincha', sitio_web: null, fecha_constitucion: null,
  giro_negocio: null, tamano_empresa: 'PEQUENA', etapa_negocio: 'CRECIMIENTO',
  numero_empleados: 10, lleva_contabilidad: true, declara_impuestos: true, estado: 'ACTIVA',
  plan: 'Inicial', subscription_state: 'ACTIVA', renewal: null, created_at: '2026-10-01T00:00:00Z',
} as unknown as AdminManagedCompany

const collaborator = {
  id: 'collaborator-1', usuario_id: 'user-1', nombres: 'Grace', apellidos: 'Hopper',
  correo: 'grace@example.org', account_state: 'ACTIVO', account_email_verified: true,
  account_mfa_enabled: false, area_especializacion: 'Tecnología', profesion: 'Ingeniera',
  trabajo_actual: null, modalidad_atencion: 'VIRTUAL', pais_atencion: 'Ecuador',
  ciudad_atencion: 'Guayaquil', anios_experiencia: 8, cv_visible: false,
  estado_disponibilidad: 'DISPONIBLE', visible_marketplace: true, estado: 'ACTIVO',
  active_appointments: 2,
  approved_at: '2026-10-01T00:00:00Z', created_at: '2026-10-01T00:00:00Z',
  specialties: ['Arquitectura de software'],
} as unknown as AdminManagedCollaborator

const page = <T,>(items: T[]) => ({ items, total: items.length, page: 1, page_size: 10, total_pages: 1 })

function renderScreen(initialEntry = '/') {
  return render(<MemoryRouter initialEntries={[initialEntry]}><AdminDataProvider><AdminUsersScreen /></AdminDataProvider></MemoryRouter>)
}

const application = {
  id: 'application-1', nombres: 'Ada', apellidos: 'Lovelace', correo: 'ada@example.org',
  area_especializacion: 'Contabilidad', estado: 'PENDIENTE', created_at: '2026-10-01T00:00:00Z',
  reviewed_at: null, tiene_cv: true, tiene_credencial: true,
}
const applicationDetail = {
  ...application, telefono: '+593999111222', pais: 'Ecuador', ciudad: 'Quito',
  especialidad_principal: 'Tributación', trabajo_actual: null, numero_licencia: 'LIC-001',
  entidad_emisora: 'Registro profesional', como_llego_safe: null, codigo_invitacion: null,
  descripcion_profesional: 'Asesoría a empresas.', modalidad_atencion: 'VIRTUAL',
  tarifa_referencial: '50.00', dias_disponibles: [1, 3], hora_inicio_referencial: '09:00:00',
  hora_fin_referencial: '13:00:00', motivo_rechazo: null, reviewed_by: null,
  evidencia_revision: null, acepta_terminos: true, acepta_validacion: true,
  archivos: [{ tipo: 'CV', nombre: 'cv.pdf', content_type: 'application/pdf', size_bytes: 100,
    scan_status: 'LIMPIO', descarga: '/api/v1/admin/applications/application-1/files/CV' }],
}

describe('AdminUsersScreen', () => {
  beforeEach(() => {
    api.companies.mockReset().mockResolvedValue(page([company]))
    api.collaborators.mockReset().mockResolvedValue(page([collaborator]))
    api.users.mockReset().mockResolvedValue(page([]))
    api.applications.mockReset().mockResolvedValue(page([]))
    api.applicationDetail.mockReset().mockResolvedValue(applicationDetail)
    api.reviewApplication.mockReset().mockResolvedValue({
      id: 'application-1', estado: 'APROBADA', reviewed_at: '2026-10-02T12:00:00Z',
      activation_delivery: 'LOCAL_SINK', decision_notice_delivery: 'NOT_APPLICABLE',
    })
    api.resendActivation.mockReset().mockResolvedValue({ id: 'application-1', activation_delivery: 'LOCAL_SINK' })
    api.localActivation.mockReset().mockResolvedValue({ ruta: '/activate-account#token=local-token' })
    api.localNotice.mockReset().mockResolvedValue({ asunto: 'Resultado de tu postulación a SAFE', mensaje: 'Motivo registrado: falta validar la credencial.' })
    api.stepUp.mockReset().mockResolvedValue({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: null })
    api.updateState.mockReset().mockResolvedValue({ id: 'user-1', estado: 'SUSPENDIDO' })
  })

  it('loads companies from the backend and hides seed-only create and delete actions', async () => {
    renderScreen()

    expect(await screen.findByText('Analytical Engines')).toBeVisible()
    expect(api.companies).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 10 }))
    expect(screen.queryByRole('button', { name: /Registrar empresa/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar empresa/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Suspender cuenta' })).toBeVisible()
    expect(screen.queryByRole('button', { name: /Suspender empresa/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/meta financiera/i)).not.toBeInTheDocument()
  })

  it('loads company and collaborator totals when opening users without company directly', async () => {
    renderScreen('/portal/admin/users?tab=tour')

    expect(await screen.findByRole('heading', { name: 'Usuarios sin empresa' })).toBeVisible()
    await waitFor(() => {
      expect(api.companies).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 1 }))
      expect(api.collaborators).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 1 }))
    })
    for (const titulo of ['Empresas', 'Colaboradores']) {
      const tarjeta = screen.getByRole('heading', { level: 3, name: titulo }).closest('article')
      await waitFor(() => expect(tarjeta).toHaveTextContent(new RegExp(`${titulo}1`)))
    }
  })

  it('shows scheduled plan changes and separates company state from account state', async () => {
    const user = userEvent.setup()
    api.companies.mockResolvedValueOnce(page([{
      ...company,
      owner_estado: 'SUSPENDIDO',
      plan: 'Plan Esencial',
      next_plan: 'Plan Crecimiento',
      next_plan_effective_at: '2026-11-29',
    } as unknown as AdminManagedCompany]))
    renderScreen()

    expect(await screen.findByText('Cambio programado a Plan Crecimiento · 29 nov 2026')).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'Estado de la empresa' })).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'Estado de la cuenta' })).toBeVisible()
    expect(screen.getByRole('row', { name: /Analytical Engines.*SUSPENDIDO.*ACTIVA/i })).toBeVisible()
    expect(screen.getByText(/acciones de suspensión y reactivación/i)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Ver empresa Analytical Engines' }))
    const companyDetail = await screen.findByRole('dialog', { name: 'Analytical Engines' })
    expect(within(companyDetail).getByText('Pequeña empresa')).toBeVisible()
  })

  it('does not repeat the area when it is already the primary specialty', async () => {
    const user = userEvent.setup()
    api.collaborators
      .mockResolvedValueOnce(page([collaborator]))
      .mockResolvedValueOnce(page([{
        ...collaborator,
        area_especializacion: 'Contabilidad y tributación',
        specialties: ['Contabilidad y tributación', 'Tributación'],
      } as unknown as AdminManagedCollaborator]))
    renderScreen()
    await user.click(screen.getByRole('tab', { name: /Colaboradores/ }))

    expect(await screen.findByText('Grace Hopper')).toBeVisible()
    expect(screen.getAllByText('Contabilidad y tributación')).toHaveLength(1)
  })

  it('requires TOTP before suspending a collaborator account and then reloads it', async () => {
    const user = userEvent.setup()
    api.collaborators
      .mockResolvedValueOnce(page([collaborator]))
      .mockResolvedValueOnce(page([collaborator]))
      .mockResolvedValueOnce(page([{ ...collaborator, account_state: 'SUSPENDIDO' }]))
    renderScreen()

    await user.click(screen.getByRole('tab', { name: /Colaboradores/ }))
    await user.click(await screen.findByRole('button', { name: 'Suspender cuenta' }))
    expect(await screen.findByText(/tiene 2 citas vigentes/i)).toBeVisible()
    expect(screen.getByText(/no cancelar[aá] las citas existentes/i)).toBeVisible()
    expect(await screen.findByRole('dialog', { name: 'Confirmar suspensión' })).toBeVisible()
    await user.type(screen.getByLabelText('Código de autenticación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Confirmar cambio' }))

    await waitFor(() => expect(api.stepUp).toHaveBeenCalledWith('123456'))
    await waitFor(() => expect(api.updateState).toHaveBeenCalledWith('user-1', 'SUSPENDIDO'))
    await waitFor(() => expect(api.collaborators).toHaveBeenCalledTimes(3))
    expect(await screen.findAllByText('Suspendido')).not.toHaveLength(0)
  })

  it('explains that suspension leaves existing appointments unchanged when none are pending', async () => {
    const user = userEvent.setup()
    api.collaborators
      .mockResolvedValueOnce(page([collaborator]))
      .mockResolvedValueOnce(page([{ ...collaborator, active_appointments: 0 }]))
    renderScreen()

    await user.click(screen.getByRole('tab', { name: /Colaboradores/ }))
    await user.click(await screen.findByRole('button', { name: 'Suspender cuenta' }))

    expect(await screen.findByText(/no tiene citas vigentes/i)).toBeVisible()
    expect(screen.getByText(/no cancelar[aá] las citas existentes/i)).toBeVisible()
  })

  it('shows a retryable error when a backend list fails', async () => {
    api.companies.mockRejectedValueOnce(new Error('Servicio no disponible.'))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent('Servicio no disponible.')
    api.companies.mockResolvedValueOnce(page([company]))
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Analytical Engines')).toBeVisible()
  })

  it('does not change account state when the TOTP step-up fails', async () => {
    const user = userEvent.setup()
    api.stepUp.mockRejectedValueOnce(new ApiRequestError('Código incorrecto.', 'ADMIN_STEP_UP_INVALID', 403))
    renderScreen()

    await user.click(screen.getByRole('tab', { name: /Colaboradores/ }))
    await user.click(await screen.findByRole('button', { name: 'Suspender cuenta' }))
    await user.type(screen.getByLabelText('Código de autenticación'), '000000')
    await user.click(screen.getByRole('button', { name: 'Confirmar cambio' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/código no es válido/i)
    expect(api.updateState).not.toHaveBeenCalled()
  })

  it('loads real applications, requires manual evidence and TOTP, then refreshes after approval', async () => {
    const user = userEvent.setup()
    api.applications.mockResolvedValue(page([application]))
    renderScreen('/portal/admin/users?tab=applications')

    expect(await screen.findByText('Ada Lovelace')).toBeVisible()
    expect(api.applications).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 10 }))
    await user.click(screen.getByRole('button', { name: 'Revisar' }))
    expect(await screen.findByRole('dialog', { name: /Ada Lovelace/ })).toBeVisible()
    expect(screen.getByRole('link', { name: /Descargar hoja de vida/ })).toHaveAttribute(
      'href', '/api/v1/admin/applications/application-1/files/CV',
    )

    await user.type(screen.getByLabelText('Código de autenticación MFA'), '123456')
    await user.click(screen.getByRole('button', { name: 'Aprobar profesional' }))
    const aviso = await screen.findByRole('alert')
    expect(aviso).toHaveTextContent(/evidencia breve/i)
    // El aviso queda junto a los botones y el foco salta al campo que falta: en un diálogo largo
    // con scroll, un aviso al fondo del cuerpo parecía un botón que no hace nada.
    expect(aviso.closest('footer')).not.toBeNull()
    expect(screen.getByLabelText('Evidencia de revisión manual para aprobar')).toHaveFocus()
    expect(api.stepUp).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Evidencia de revisión manual para aprobar'), 'Registro público consultado; nombre y vigencia coinciden.')
    await user.click(screen.getByRole('button', { name: 'Aprobar profesional' }))

    await waitFor(() => expect(api.stepUp).toHaveBeenCalledWith('123456'))
    await waitFor(() => expect(api.reviewApplication).toHaveBeenCalledWith('application-1', {
      estado: 'APROBADA', evidencia_revision: 'Registro público consultado; nombre y vigencia coinciden.',
    }))
    expect(await screen.findByRole('status')).toHaveTextContent(/enlace quedó en el buzón local/i)
    // Las llamadas con pageSize 1 son los conteos de las tarjetas; el panel recarga su lista una vez.
    expect(api.applications.mock.calls.filter(([query]) => query?.pageSize !== 1)).toHaveLength(2)
  })

  it('keeps the review open and does not send a decision if step-up fails', async () => {
    const user = userEvent.setup()
    api.applications.mockResolvedValue(page([application]))
    api.stepUp.mockRejectedValueOnce(new ApiRequestError('Código incorrecto.', 'ADMIN_STEP_UP_INVALID', 403))
    renderScreen('/portal/admin/users?tab=applications')

    await user.click(await screen.findByRole('button', { name: 'Revisar' }))
    await user.type(screen.getByLabelText('Evidencia de revisión manual para aprobar'), 'Registro público consultado; nombre y vigencia coinciden.')
    await user.type(screen.getByLabelText('Código de autenticación MFA'), '000000')
    await user.click(screen.getByRole('button', { name: 'Aprobar profesional' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/código no es válido/i)
    expect(screen.getByRole('dialog', { name: /Ada Lovelace/ })).toBeVisible()
    expect(api.reviewApplication).not.toHaveBeenCalled()
  })

  it('requires a rejection reason and records a rejection without an activation email', async () => {
    const user = userEvent.setup()
    api.applications
      .mockResolvedValueOnce(page([application]))
      .mockResolvedValueOnce(page([{ ...application, estado: 'RECHAZADA' }]))
    api.reviewApplication.mockResolvedValueOnce({
      id: 'application-1', estado: 'RECHAZADA', reviewed_at: '2026-10-02T12:00:00Z',
      activation_delivery: 'NOT_APPLICABLE', decision_notice_delivery: 'LOCAL_SINK',
    })
    renderScreen('/portal/admin/users?tab=applications')

    await user.click(await screen.findByRole('button', { name: 'Revisar' }))
    expect(await screen.findByRole('dialog', { name: /Ada Lovelace/ })).toBeVisible()
    await user.type(await screen.findByLabelText(/MFA$/), '123456')
    await user.click(screen.getByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/motivo de rechazo/i)
    expect(api.stepUp).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Motivo de rechazo'), 'La credencial no coincide con la fuente consultada.')
    await user.click(screen.getByRole('button', { name: 'Rechazar' }))
    await waitFor(() => expect(api.stepUp).toHaveBeenCalledWith('123456'))
    await waitFor(() => expect(api.reviewApplication).toHaveBeenCalledWith('application-1', {
      estado: 'RECHAZADA', motivo_rechazo: 'La credencial no coincide con la fuente consultada.',
    }))
    expect(await screen.findByRole('status')).toHaveTextContent(/motivo quedó en un aviso del buzón local/i)
    await user.click(screen.getByRole('button', { name: 'Ver aviso del buzón local' }))
    expect(await screen.findByRole('dialog', { name: 'Resultado de tu postulación a SAFE' })).toHaveTextContent('falta validar la credencial')
  })

  it('renews an activation link only for an approved account still pending activation', async () => {
    const user = userEvent.setup()
    api.applications.mockResolvedValue(page([{ ...application, estado: 'APROBADA' }]))
    api.applicationDetail.mockResolvedValue({ ...applicationDetail, estado: 'APROBADA', activation_pending: true })
    renderScreen('/portal/admin/users?tab=applications')

    await user.click(await screen.findByRole('button', { name: 'Revisar' }))
    expect(await screen.findByText('Activación pendiente')).toBeVisible()
    await user.type(screen.getByLabelText(/MFA$/), '123456')
    await user.click(screen.getByRole('button', { name: 'Reenviar enlace de activación' }))

    await waitFor(() => expect(api.stepUp).toHaveBeenCalledWith('123456'))
    await waitFor(() => expect(api.resendActivation).toHaveBeenCalledWith('application-1'))
    expect(await screen.findByRole('status')).toHaveTextContent(/enlace anterior quedó invalidado/i)
    expect(screen.getByRole('button', { name: 'Abrir enlace de activación local' })).toBeVisible()
  })
})
