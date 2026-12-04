import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  ApiRequestError,
  getCompanyOnboardingCatalogs,
  registerCompany,
  validateCompanyRuc,
  type CompanyOnboardingCatalogs,
  type CompanyRegistrationResponse,
} from '@/api/public'
import { EmpresaRegistrarScreen } from './EmpresaRegistrarScreen'

const portal = vi.hoisted(() => ({
  empresas: [] as unknown[],
  preferencias: { modoGuiado: false },
  addEmpresa: vi.fn(),
  setEmpresaActiva: vi.fn(),
}))
const auth = vi.hoisted(() => ({ userId: 'empresa-1' }))

vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => portal }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: { userId: auth.userId, role: 'EMPRESA' }, updateUser: vi.fn() }) }))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCompanyOnboardingCatalogs: vi.fn(),
  validateCompanyRuc: vi.fn(),
  registerCompany: vi.fn(),
}))

const catalogos: CompanyOnboardingCatalogs = {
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
    { id: 'act-1', codigo: 'M6920', nombre: 'Actividades de contabilidad', sector: null, categoria: null },
  ],
  estructuras_societarias: [
    { id: 'est-1', codigo: 'PN', nombre: 'Persona natural con negocio', tipo_persona: 'NATURAL' },
    { id: 'est-2', codigo: 'SAS', nombre: 'Sociedad por acciones simplificada', tipo_persona: 'JURIDICA' },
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

type Usuario = ReturnType<typeof userEvent.setup>

async function elegir(user: Usuario, combobox: string, opcion: string) {
  await user.click(screen.getByRole('combobox', { name: combobox }))
  await user.click(await screen.findByRole('option', { name: opcion }))
}

async function completarPaso1(user: Usuario) {
  await user.type(screen.getByLabelText('Razón social'), 'Andes Contables S.A.S.')
  await user.type(screen.getByLabelText('Nombre comercial'), 'Andes Contables')
  await user.type(screen.getByLabelText('RUC'), '1790012345001')
  await elegir(user, 'Estructura societaria', 'Persona natural con negocio')
  fireEvent.change(screen.getByLabelText('Fecha de constitución'), { target: { value: '2020-05-04' } })
  await user.type(screen.getByLabelText('Número de empleados'), '12')
}

async function completarPaso2(user: Usuario) {
  await elegir(user, 'Régimen tributario', 'Régimen General')
  await elegir(user, 'Actividad económica', 'M6920 - Actividades de contabilidad')
  await user.click(screen.getAllByRole('button', { name: 'Sí' })[0])
}

async function completarPaso3(user: Usuario, cedula = '1712345678') {
  await user.type(screen.getByLabelText('Correo'), 'info@andes.ec')
  await user.type(screen.getByLabelText('Teléfono'), '022345678')
  await user.type(screen.getByLabelText('Nombre del representante legal'), 'Ana Andrade')
  await user.type(screen.getByLabelText('Cédula del representante'), cedula)
  await elegir(user, 'Provincia', 'Pichincha')
  await user.type(screen.getByLabelText('Ciudad'), 'Quito')
  await user.type(screen.getByLabelText('Dirección'), 'Av. Amazonas 123')
}

async function siguiente(user: Usuario, tituloEsperado: string) {
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  expect(await screen.findByRole('heading', { name: tituloEsperado })).toBeInTheDocument()
}

function montar() {
  return render(
    <MemoryRouter initialEntries={['/app/empresa/registrar']}>
      <Routes>
        <Route path="/app/empresa/registrar" element={<EmpresaRegistrarScreen />} />
        <Route path="/app/empresa" element={<h1>pantalla empresa</h1>} />
        <Route path="/app/dashboard" element={<h1>pantalla dashboard</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

async function montarConCatalogos() {
  const user = userEvent.setup()
  montar()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled())
  return user
}

describe('EmpresaRegistrarScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.userId = 'empresa-1'
    sessionStorage.clear()
    portal.empresas = []
    portal.preferencias = { modoGuiado: false }
    // JSDOM omite estas APIs que Radix usa en un navegador real.
    Object.defineProperty(window, 'PointerEvent', { configurable: true, value: MouseEvent })
    Object.defineProperty(Element.prototype, 'hasPointerCapture', { configurable: true, value: () => false })
    Object.defineProperty(Element.prototype, 'releasePointerCapture', { configurable: true, value: () => {} })
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
    vi.mocked(getCompanyOnboardingCatalogs).mockResolvedValue(catalogos)
    vi.mocked(validateCompanyRuc).mockResolvedValue({
      is_valid: true, normalized_ruc: '1790012345001', validation_level: 'FORMATO', code: null,
      message: 'Formato de RUC válido.',
    })
    vi.mocked(registerCompany).mockResolvedValue({
      id: 'emp-1', ruc: '1790012345001', razon_social: 'Andes Contables S.A.S.',
      nombre_comercial: 'Andes Contables', estado: 'ACTIVA', regimen_tributario: 'GENERAL',
      tamano_empresa: 'MICRO', etapa_negocio: 'INICIAL',
      ventas_anuales: null, periodo_ventas_anuales: null, fuente_clasificacion_tamano: 'PERSONAL_REGISTRADO',
      created_at: '2026-10-04', representante: { nombre: 'Ana Andrade' }, active_company_id: 'emp-1',
    } satisfies CompanyRegistrationResponse)
  })

  it('muestra los errores del paso 1 y no valida el RUC si faltan datos', async () => {
    const user = await montarConCatalogos()
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('La razón social es obligatoria.')).toBeInTheDocument()
    expect(screen.getByText('Selecciona la estructura societaria.')).toBeInTheDocument()
    expect(validateCompanyRuc).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Datos generales' })).toBeInTheDocument()
  })

  it('muestra ayuda junto a los campos sin cambiar sus nombres accesibles cuando el modo guiado está activo', async () => {
    portal.preferencias = { modoGuiado: true }
    await montarConCatalogos()

    expect(await screen.findByRole('button', { name: 'Ayuda: Razón social' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'RUC' })).toBeInTheDocument()
  })

  it('oculta las ayudas cuando el modo guiado está desactivado', async () => {
    await montarConCatalogos()

    expect(screen.queryByRole('button', { name: 'Ayuda: Razón social' })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Razón social' })).toBeInTheDocument()
  })

  it('no avanza cuando el backend rechaza el RUC', async () => {
    vi.mocked(validateCompanyRuc).mockResolvedValue({
      is_valid: false, normalized_ruc: '1790012345001', validation_level: 'FORMATO', code: 'RUC_INVALIDO',
      message: 'El RUC no tiene un formato válido.',
    })
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByText('El RUC no tiene un formato válido.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Datos generales' })).toBeInTheDocument()
  })

  it('explica junto al campo si la cédula tiene menos de diez dígitos', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await siguiente(user, 'Datos fiscales')
    await completarPaso2(user)
    await siguiente(user, 'Contacto y representante')
    await completarPaso3(user, '123456789')

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(await screen.findByText('Ingresa los 10 dígitos de la cédula, sin espacios ni guiones.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Contacto y representante' })).toBeInTheDocument()
    expect(registerCompany).not.toHaveBeenCalled()
  }, 15_000)

  it('cambiar el tipo de contribuyente borra la estructura societaria elegida', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await elegir(user, 'Tipo de contribuyente', 'Persona Jurídica')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Selecciona la estructura societaria.')).toBeInTheDocument()
    expect(validateCompanyRuc).not.toHaveBeenCalled()
  })

  it('recorre los cuatro pasos y registra la empresa con las ventas declaradas y su ejercicio', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    fireEvent.change(screen.getByLabelText('Ventas del último ejercicio (opcional)'), { target: { value: '120000' } })
    fireEvent.change(screen.getByLabelText('Año de esas ventas'), { target: { value: '2025' } })
    await siguiente(user, 'Datos fiscales')
    await completarPaso2(user)
    await siguiente(user, 'Contacto y representante')
    await completarPaso3(user)
    await siguiente(user, 'Revisión')

    expect(screen.getByText('Andes Contables S.A.S.')).toBeInTheDocument()
    expect(screen.getByText('M6920 - Actividades de contabilidad')).toBeInTheDocument()
    expect(screen.getByText('No registrado')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Registrar empresa' }))
    expect(await screen.findByRole('heading', { name: 'pantalla dashboard' })).toBeInTheDocument()
    expect(registerCompany).toHaveBeenCalledWith({
      ruc: '1790012345001',
      razon_social: 'Andes Contables S.A.S.',
      nombre_comercial: 'Andes Contables',
      tipo_persona: 'NATURAL',
      estructura_societaria_id: 'est-1',
      regimen_tributario: 'GENERAL',
      actividad_economica_id: 'act-1',
      fecha_constitucion: '2020-05-04',
      numero_empleados: 12,
      ventas_anuales: 120000,
      periodo_ventas_anuales: 2025,
      lleva_contabilidad: true,
      agente_retencion: false,
      correo_empresarial: 'info@andes.ec',
      telefono_empresarial: '022345678',
      sitio_web: null,
      representante: { nombre: 'Ana Andrade', cedula: '1712345678' },
      provincia: 'Pichincha',
      ciudad: 'Quito',
      direccion: 'Av. Amazonas 123',
    })
    expect(portal.addEmpresa).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'emp-1', nombre: 'Andes Contables', iniciales: 'AC' }),
    )
    expect(portal.setEmpresaActiva).toHaveBeenCalledWith('emp-1')
    expect(sessionStorage.length).toBe(0)
  }, 15_000)

  it('rechaza empleados negativos o fraccionarios antes de validar el RUC', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    fireEvent.change(screen.getByLabelText('Número de empleados'), { target: { value: '-1' } })
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(await screen.findByText('Ingresa un número entero de empleados igual o mayor a cero.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Datos generales' })).toBeInTheDocument()
    expect(validateCompanyRuc).not.toHaveBeenCalled()
  })

  it('oculta Negocio Popular para sociedades y fija contabilidad en Sí', async () => {
    const user = await montarConCatalogos()
    await user.click(screen.getByRole('combobox', { name: 'Tipo de contribuyente' }))
    await user.click(await screen.findByRole('option', { name: 'Persona Jurídica' }))
    await user.type(screen.getByLabelText('Razón social'), 'Andes S.A.S.')
    await user.type(screen.getByLabelText('Nombre comercial'), 'Andes')
    await user.type(screen.getByLabelText('RUC'), '1792146739001')
    await elegir(user, 'Estructura societaria', 'Sociedad por acciones simplificada')
    fireEvent.change(screen.getByLabelText('Fecha de constitución'), { target: { value: '2020-05-04' } })
    await user.type(screen.getByLabelText('Número de empleados'), '2')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByRole('heading', { name: 'Datos fiscales' })).toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'Régimen tributario' }))
    expect(screen.queryByRole('option', { name: 'RIMPE Negocio Popular' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('option', { name: 'RIMPE Emprendedor' }))
    expect(screen.getAllByRole('button', { name: 'Sí' })[0]).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('button', { name: 'No' })[0]).toBeDisabled()
  }, 15_000)

  it('avisa y enfoca un correo incompleto antes de cambiar al paso siguiente', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await siguiente(user, 'Datos fiscales')
    await completarPaso2(user)
    await siguiente(user, 'Contacto y representante')
    await completarPaso3(user)
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'correo-incompleto' } })
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(await screen.findByText('Ingresa un correo electrónico válido.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Contacto y representante' })).toBeInTheDocument()
    expect(screen.getByLabelText('Correo')).toHaveFocus()
    expect(registerCompany).not.toHaveBeenCalled()
  }, 15_000)

  it('recupera el borrador en la misma cuenta, lo separa por cuenta y permite descartarlo', async () => {
    const user = userEvent.setup()
    const primera = montar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled())
    await user.type(screen.getByLabelText('Razón social'), 'Andes Contables S.A.S.')
    await user.type(screen.getByLabelText('Nombre comercial'), 'Andes Contables')
    await user.type(screen.getByLabelText('RUC'), '1790012345001')
    await user.type(screen.getByLabelText('Número de empleados'), '12')
    const storedDraft = sessionStorage.getItem('safe.portal.empresa-registro-borrador.v1:empresa-1')
    expect(storedDraft).not.toBeNull()
    expect(storedDraft).not.toContain('1790012345001')
    primera.unmount()

    auth.userId = 'empresa-2'
    const segunda = montar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled())
    expect(screen.queryByText(/Recuperamos tu avance/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Razón social')).toHaveValue('')
    segunda.unmount()

    auth.userId = 'empresa-1'
    const mismaCuenta = montar()
    await waitFor(() => expect(screen.getByText(/Recuperamos tu avance/)).toBeInTheDocument())
    expect(screen.getByLabelText('Razón social')).toHaveValue('Andes Contables S.A.S.')
    expect(screen.getByLabelText('Nombre comercial')).toHaveValue('Andes Contables')
    expect(screen.getByLabelText('Número de empleados')).toHaveValue(12)
    expect(screen.getByLabelText('RUC')).toHaveValue('')
    expect(screen.getByText(/por privacidad no incluye el RUC ni la cédula/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Descartar borrador' }))
    expect(screen.queryByText(/Recuperamos tu avance/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Razón social')).toHaveValue('')
    expect(sessionStorage.getItem('safe.portal.empresa-registro-borrador.v1:empresa-1')).toBeNull()
    mismaCuenta.unmount()
  }, 15_000)

  it('muestra el error del backend al registrar y permite reintentar sin perder la revisión', async () => {
    vi.mocked(registerCompany).mockRejectedValueOnce(new Error('El RUC ya está registrado.'))
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await siguiente(user, 'Datos fiscales')
    await completarPaso2(user)
    await siguiente(user, 'Contacto y representante')
    await completarPaso3(user)
    await siguiente(user, 'Revisión')

    await user.click(screen.getByRole('button', { name: 'Registrar empresa' }))
    expect(await screen.findByText('El RUC ya está registrado.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Revisión' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Registrar empresa' })).toBeEnabled()
    expect(portal.addEmpresa).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Registrar empresa' }))
    expect(await screen.findByRole('heading', { name: 'pantalla dashboard' })).toBeInTheDocument()
    expect(registerCompany).toHaveBeenCalledTimes(2)
  }, 15_000)

  it('muestra como toast el error específico y vuelve al campo rechazado por el servidor', async () => {
    vi.mocked(registerCompany).mockRejectedValueOnce(new ApiRequestError(
      'Revisa los datos enviados.',
      'VALIDATION_ERROR',
      422,
      { 'representante.cedula': ['El formato no es válido.'] },
    ))
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await siguiente(user, 'Datos fiscales')
    await completarPaso2(user)
    await siguiente(user, 'Contacto y representante')
    await completarPaso3(user)
    await siguiente(user, 'Revisión')

    await user.click(screen.getByRole('button', { name: 'Registrar empresa' }))

    expect(await screen.findByRole('heading', { name: 'Contacto y representante' })).toBeInTheDocument()
    expect(await screen.findByText('Ingresa los 10 dígitos de la cédula, sin espacios ni guiones.')).toBeInTheDocument()
    const toast = screen.getByTestId('registro-empresa-toast')
    expect(toast).toHaveAttribute('role', 'alert')
    expect(toast).toHaveClass('fixed')
    expect(toast).toHaveTextContent('La cédula del representante')
    expect(screen.queryByText('Revisa los datos enviados.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar aviso' })).toBeInTheDocument()
    expect(registerCompany).toHaveBeenCalledTimes(1)
    expect(portal.addEmpresa).not.toHaveBeenCalled()
  }, 15_000)

  it('Atrás en el paso 2 vuelve al paso 1 conservando los datos', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await siguiente(user, 'Datos fiscales')
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getByRole('heading', { name: 'Datos generales' })).toBeInTheDocument()
    expect(screen.getByLabelText('Razón social')).toHaveValue('Andes Contables S.A.S.')
  }, 15_000)

  it('Atrás en el paso 1 vuelve al dashboard si no hay empresas', async () => {
    const user = await montarConCatalogos()
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(await screen.findByRole('heading', { name: 'pantalla dashboard' })).toBeInTheDocument()
  })

  it('permite reintentar la carga de catálogos', async () => {
    vi.mocked(getCompanyOnboardingCatalogs).mockRejectedValueOnce(new Error('Catálogos caídos.'))
    const user = userEvent.setup()
    montar()
    expect(await screen.findByText('Catálogos caídos.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled())
    expect(screen.queryByText('Catálogos caídos.')).not.toBeInTheDocument()
  })
})
