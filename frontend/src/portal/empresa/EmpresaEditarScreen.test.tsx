import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Empresa } from '@/portal/types'
import {
  getCompanyOnboardingCatalogs,
  updateOwnedCompany,
  type CompanyOnboardingCatalogs,
} from '@/api/public'
import { EmpresaEditarScreen } from './EmpresaEditarScreen'

const portal = vi.hoisted(() => ({
  empresaActiva: {} as Empresa,
  serverOwnedCompanyIds: new Set<string>(),
  updateEmpresa: vi.fn(),
}))

vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => portal }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCompanyOnboardingCatalogs: vi.fn(),
  updateOwnedCompany: vi.fn(),
}))

const catalogs: CompanyOnboardingCatalogs = {
  tipos_persona: [
    { codigo: 'NATURAL', nombre: 'Persona Natural' },
    { codigo: 'JURIDICA', nombre: 'Persona Jurídica' },
  ],
  regimenes_tributarios: [
    { codigo: 'GENERAL', nombre: 'Régimen General' },
    { codigo: 'RIMPE_EMPRENDEDOR', nombre: 'RIMPE Emprendedor' },
    { codigo: 'RIMPE_NEGOCIO_POPULAR', nombre: 'RIMPE Negocio Popular' },
  ],
  actividades_economicas: [
    { id: 'activity-1', codigo: 'M6920', nombre: 'Actividades de contabilidad', sector: 'Servicios', categoria: 'Profesional' },
  ],
  estructuras_societarias: [
    { id: 'structure-natural', codigo: 'PERSONA_NATURAL', nombre: 'Persona natural con negocio', tipo_persona: 'NATURAL' },
    { id: 'structure-sas', codigo: 'SAS', nombre: 'Sociedad por Acciones Simplificada', tipo_persona: 'JURIDICA' },
  ],
  tipos_contribuyente: [
    { id: 'tax-natural-general', codigo: 'PERSONA_NATURAL_GENERAL', nombre: 'Persona natural - Régimen General', tipo_persona: 'NATURAL', regimen_tributario: 'GENERAL' },
    { id: 'tax-society-general', codigo: 'SOCIEDAD_GENERAL', nombre: 'Sociedad - Régimen General', tipo_persona: 'JURIDICA', regimen_tributario: 'GENERAL' },
    { id: 'tax-rimpe-natural', codigo: 'RIMPE_EMPRENDEDOR', nombre: 'RIMPE Emprendedor', tipo_persona: 'NATURAL', regimen_tributario: 'RIMPE' },
    { id: 'tax-rimpe-society', codigo: 'RIMPE_EMPRENDEDOR_SOCIEDAD', nombre: 'RIMPE Emprendedor - Sociedad', tipo_persona: 'JURIDICA', regimen_tributario: 'RIMPE' },
    { id: 'tax-popular', codigo: 'RIMPE_NEGOCIO_POPULAR', nombre: 'RIMPE Negocio Popular', tipo_persona: 'NATURAL', regimen_tributario: 'RIMPE' },
  ],
  provincias: ['Pichincha', 'Guayas'],
  opciones_booleanas: [],
}

function empresaInicial(): Empresa {
  return {
    id: 'company-1', nombre: 'Andes', ruc: '1792146739001', iniciales: 'AN', estado: 'Activa',
    estructuraSocietariaId: 'structure-sas', actividadEconomicaId: 'activity-1',
    regimenTributarioCodigo: 'GENERAL', plan: 'Plan Esencial',
    general: {
      razonSocial: 'Andes S.A.S.', tipoContribuyente: 'Persona Jurídica',
      fechaConstitucion: '2020-05-04', numeroEmpleados: '12',
      ventasAnuales: '120000', periodoVentasAnuales: '2025',
    },
    clasificacionTamano: {
      tamano: 'PEQUENA', fuente: 'VENTAS_ANUALES_DECLARADAS',
      periodoVentasAnuales: 2025, ventasAnuales: '120000.00',
    },
    fiscal: {
      regimenTributario: 'Régimen General', actividadEconomica: 'M6920 - Actividades de contabilidad',
      obligadoContabilidad: 'Sí', agenteRetencion: 'No',
    },
    contacto: { correo: 'info@andes.ec', telefono: '022345678', sitioWeb: '' },
    representante: { nombre: 'Ana Andrade', cedula: '1712345678' },
    ubicacion: { provincia: 'Pichincha', ciudad: 'Quito', direccion: 'Av. Amazonas 123' },
    meta: { fechaRegistroSafe: '4 may 2020' },
  }
}

function montar() {
  return render(
    <MemoryRouter initialEntries={['/app/empresa/editar']}>
      <Routes>
        <Route path="/app/empresa/editar" element={<EmpresaEditarScreen />} />
        <Route path="/app/empresa" element={<h1>perfil empresa</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('EmpresaEditarScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    portal.empresaActiva = empresaInicial()
    portal.serverOwnedCompanyIds = new Set(['company-1'])
    vi.mocked(getCompanyOnboardingCatalogs).mockResolvedValue(catalogs)
    vi.mocked(updateOwnedCompany).mockResolvedValue({} as Awaited<ReturnType<typeof updateOwnedCompany>>)
    Object.defineProperty(window, 'PointerEvent', { configurable: true, value: MouseEvent })
    Object.defineProperty(Element.prototype, 'hasPointerCapture', { configurable: true, value: () => false })
    Object.defineProperty(Element.prototype, 'releasePointerCapture', { configurable: true, value: () => {} })
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
  })

  it('solo envía el correo editado y no pide confirmar datos fiscales que no cambiaron', async () => {
    const user = userEvent.setup()
    montar()
    await waitFor(() => expect(getCompanyOnboardingCatalogs).toHaveBeenCalled())
    await user.clear(screen.getByLabelText('Correo'))
    await user.type(screen.getByLabelText('Correo'), 'nuevo@andes.ec')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(updateOwnedCompany).toHaveBeenCalledTimes(1))
    expect(updateOwnedCompany).toHaveBeenCalledWith('company-1', {
      correo_empresarial: 'nuevo@andes.ec', confirmar_datos_sensibles: false,
    })
    expect(portal.updateEmpresa).toHaveBeenCalled()
  })

  it('exige confirmar explícitamente el cambio de datos sensibles', async () => {
    const user = userEvent.setup()
    montar()
    await waitFor(() => expect(getCompanyOnboardingCatalogs).toHaveBeenCalled())
    await user.clear(screen.getByLabelText('Representante legal'))
    await user.type(screen.getByLabelText('Representante legal'), 'Nueva Representante')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Confirma el cambio de datos sensibles antes de guardar.')).toBeInTheDocument()
    expect(updateOwnedCompany).not.toHaveBeenCalled()

    await user.click(screen.getByRole('checkbox', { name: 'Confirmo el cambio de datos sensibles' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateOwnedCompany).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateOwnedCompany).mock.calls[0]![1]).toMatchObject({ confirmar_datos_sensibles: true })
  })

  it('muestra el error de correo en español y conserva el valor sin enviar cambios', async () => {
    const user = userEvent.setup()
    montar()
    await waitFor(() => expect(getCompanyOnboardingCatalogs).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'correo-incompleto' } })
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Ingresa un correo electrónico válido.')).toBeInTheDocument()
    expect(screen.getByLabelText('Correo')).toHaveValue('correo-incompleto')
    expect(updateOwnedCompany).not.toHaveBeenCalled()
  })

  it('no ofrece Negocio Popular para una sociedad', async () => {
    const user = userEvent.setup()
    montar()
    await waitFor(() => expect(getCompanyOnboardingCatalogs).toHaveBeenCalled())
    await user.click(screen.getByRole('combobox', { name: 'Régimen tributario' }))

    expect(screen.queryByRole('option', { name: 'RIMPE Negocio Popular' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'RIMPE Emprendedor' })).toBeInTheDocument()
    // El código del tipo (SOCIEDAD_GENERAL) no es el del régimen (GENERAL): antes la opción
    // desaparecía y el campo de una empresa en Régimen General se veía vacío.
    expect(screen.getByRole('option', { name: 'Régimen General' })).toBeInTheDocument()
  })

  it('vuelve a cargar el formulario cuando llega otra empresa', async () => {
    const view = montar()
    await waitFor(() => expect(getCompanyOnboardingCatalogs).toHaveBeenCalled())
    expect(screen.getByLabelText('Correo')).toHaveValue(portal.empresaActiva.contacto.correo)

    portal.empresaActiva = {
      ...empresaInicial(),
      id: 'company-2',
      contacto: { ...empresaInicial().contacto, correo: 'otra@empresa.ec' },
    }
    view.rerender(
      <MemoryRouter initialEntries={['/app/empresa/editar']}>
        <Routes>
          <Route path="/app/empresa/editar" element={<EmpresaEditarScreen />} />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByLabelText('Correo')).toHaveValue('otra@empresa.ec'))
  })
})
