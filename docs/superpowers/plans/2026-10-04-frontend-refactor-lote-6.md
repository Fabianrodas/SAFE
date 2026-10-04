# Refactor del frontend — Lote 6: dividir pantallas grandes en subcomponentes

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** partir `EditarPerfilScreen.tsx` (1066 líneas), `EmpresaRegistrarScreen.tsx` (649) y `ReservaModal.tsx` (1108) en subcomponentes de presentación, sin cambiar lo que se ve ni lo que hace la pantalla.

**Arquitectura:** cada pantalla conserva su estado, validación, efectos y guardado; los subcomponentes solo reciben valores y callbacks por props. La lógica pura (tipos, constantes, validadores) pasa a un módulo `.ts` junto a los subcomponentes. Para garantizar "cero cambio visual" se captura el DOM de cada pantalla en varios estados **antes** de tocar nada, con un test de snapshots temporal que se borra al final del lote.

**Stack:** React 18, TypeScript, Vitest y Testing Library (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-10-03-frontend-refactor-design.md` (sección 4, puntos 2 a 4).

## Restricciones globales

- No tocar: `portal/data/semilla-portal.ts`, `portal/admin/data/semilla.json`, `PortalDataContext.tsx`, `AdminDataContext.tsx`, `MetodosPagoScreen.tsx`, `plan/catalogo.ts`, `portal/indicadores/*`, `AdminAuditScreen.tsx`, `AdminIncidentDrawer.tsx`, `AdminSecurityAlertsContext.tsx`.
- `ReservaModal.tsx`: **solo** se extraen las vistas de los pasos que no son pago (1, 2, 3 y éxito), el resumen y el indicador de progreso. La sección `PAGO`, el footer (con los botones `SAFE_MOCK`), todos los `useEffect`, `enviar`, `reintentarPago` y `simularResultadoPago` quedan en el archivo sin cambios.
- Se mantienen las props públicas de las tres pantallas, los textos, los `id`, los `aria-*` y los `data-testid`.
- Los efectos con avisos de lint (`ReservaModal`) no se tocan: el lote no corrige avisos.
- Los tests existentes no se modifican.
- Commit en español, prefijo `refactor(frontend):`, termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No commitear `SAFE-backend-production-roadmap/STATUS_BOARD.md` (cambios locales del usuario).
- Comandos desde `frontend/`. Tests: `npm run test:run:ci -- <filtro>`.
- **Líneas base** (2026-10-04, después del lote 5): lint 0 errores / 58 avisos; Vitest con 8 fallos conocidos en tests admin de TOTP (fallan igual antes del refactor); Playwright de producción 34 pasan / 18 se saltan / falla `email-verification` (ruta de Python de Windows en el spec).
- `git fetch origin` hecho el 2026-10-04: `origin/main` no avanzó.

## Foco de revisión

1. **Foco al cambiar de paso en la reserva:** el `ref` del título del paso ahora llega por props (`tituloRef`). Tras "Continuar", el foco debe quedar en el título del paso 2. Lo cubre la Tarea 1 (`ReservaModal.test.tsx`).
2. **Guardado bloqueado en el perfil:** el scroll y el foco van al encabezado de la primera sección con error, cuyos `ref` ahora viven en subcomponentes. Lo cubre la Tarea 1 (`EditarPerfilFoco.test.tsx`).
3. **Cambiar el tipo de contribuyente borra la estructura societaria** en el registro de empresa. Lo cubre la Tarea 1 (`EmpresaRegistrarScreen.test.tsx`).
4. **Cambiar de servicio en la reserva vuelve a pedir disponibilidad** para el servicio nuevo. Lo cubre la Tarea 1 (`ReservaModal.test.tsx`).
5. **Árbol DOM idéntico** en todos los estados capturados. Lo cubre el test temporal de snapshots (Tareas 1 y 5).

---

### Tarea 1: red de seguridad

Todo se escribe y se corre **contra el código actual**. Los tests permanentes deben pasar antes de dividir nada; el test de snapshots graba el DOM de referencia.

**Archivos:**
- Crear: `frontend/src/portal/empresa/EmpresaRegistrarScreen.test.tsx` (permanente; hoy la pantalla no tiene tests).
- Crear: `frontend/src/portal/marketplace/ReservaModal.test.tsx` (permanente; hoy solo la cubre Playwright).
- Crear: `frontend/src/portal/colaborador/perfil/EditarPerfilFoco.test.tsx` (permanente; el test existente de la pantalla no se toca).
- Crear (temporal, **no se commitea**): `frontend/src/lote6-dom.snapshot.test.tsx` y su carpeta `frontend/src/__snapshots__/`.

**Interfaces:**
- Consume: `EmpresaRegistrarScreen`, `ReservaModal`, `EditarPerfilScreen` con sus props actuales.
- Produce: los snapshots de referencia que la Tarea 5 compara.

- [ ] **Paso 1: `EmpresaRegistrarScreen.test.tsx`.**

```tsx
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  getCompanyOnboardingCatalogs,
  registerCompany,
  validateCompanyRuc,
  type CompanyOnboardingCatalogs,
  type CompanyRegistrationResponse,
} from '@/api/public'
import { EmpresaRegistrarScreen } from './EmpresaRegistrarScreen'

const portal = vi.hoisted(() => ({
  empresas: [] as unknown[],
  addEmpresa: vi.fn(),
  setEmpresaActiva: vi.fn(),
}))

vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => portal }))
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
  regimenes_tributarios: [{ codigo: 'GENERAL', nombre: 'Régimen General' }],
  actividades_economicas: [
    { id: 'act-1', codigo: 'M6920', nombre: 'Actividades de contabilidad', sector: null, categoria: null },
  ],
  estructuras_societarias: [
    { id: 'est-1', codigo: 'PN', nombre: 'Persona natural con negocio', tipo_persona: 'NATURAL' },
    { id: 'est-2', codigo: 'SAS', nombre: 'Sociedad por acciones simplificada', tipo_persona: 'JURIDICA' },
  ],
  tipos_contribuyente: [],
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

async function completarPaso3(user: Usuario) {
  await user.type(screen.getByLabelText('Correo'), 'info@andes.ec')
  await user.type(screen.getByLabelText('Teléfono'), '022345678')
  await user.type(screen.getByLabelText('Nombre del representante legal'), 'Ana Andrade')
  await user.type(screen.getByLabelText('Cédula del representante'), '1712345678')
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
    portal.empresas = []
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
      nombre_comercial: 'Andes Contables', estado: 'ACTIVA', tamano_empresa: 'MICRO', etapa_negocio: 'INICIAL',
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

  it('cambiar el tipo de contribuyente borra la estructura societaria elegida', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await elegir(user, 'Tipo de contribuyente', 'Persona Jurídica')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Selecciona la estructura societaria.')).toBeInTheDocument()
    expect(validateCompanyRuc).not.toHaveBeenCalled()
  })

  it('recorre los cuatro pasos y registra la empresa con los datos ingresados', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await siguiente(user, 'Datos fiscales')
    await completarPaso2(user)
    await siguiente(user, 'Contacto y representante')
    await completarPaso3(user)
    await siguiente(user, 'Revisión')

    expect(screen.getByText('Andes Contables S.A.S.')).toBeInTheDocument()
    expect(screen.getByText('M6920 - Actividades de contabilidad')).toBeInTheDocument()
    expect(screen.getByText('No registrado')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Registrar empresa' }))
    expect(await screen.findByRole('heading', { name: 'pantalla empresa' })).toBeInTheDocument()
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
  })

  it('Atrás en el paso 2 vuelve al paso 1 conservando los datos', async () => {
    const user = await montarConCatalogos()
    await completarPaso1(user)
    await siguiente(user, 'Datos fiscales')
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getByRole('heading', { name: 'Datos generales' })).toBeInTheDocument()
    expect(screen.getByLabelText('Razón social')).toHaveValue('Andes Contables S.A.S.')
  })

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
```

- [ ] **Paso 2: `ReservaModal.test.tsx`.**

```tsx
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  createMarketplaceCheckoutIntent,
  createMarketplaceReservation,
  getMarketplaceAvailability,
  getMarketplacePaymentStatus,
  simulateMarketplacePaymentEvent,
  type MarketplaceAvailabilityResponse,
  type MarketplacePaymentStatusResponse,
  type MarketplaceReservationResponse,
} from '@/api/public'
import type { ColaboradorMarketplace, ServicioProfesional } from '@/portal/types'
import { ReservaModal } from './ReservaModal'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ empresaActiva: { nombre: 'Andes Contables' }, empresaActivaId: 'emp-1' }),
}))
vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getMarketplaceAvailability: vi.fn(),
  createMarketplaceReservation: vi.fn(),
  createMarketplaceCheckoutIntent: vi.fn(),
  getMarketplacePaymentStatus: vi.fn(),
  simulateMarketplacePaymentEvent: vi.fn(),
}))

const profesional = {
  id: 'col-1', nombres: 'Ada', apellidos: 'Lovelace', zonaHoraria: 'America/Guayaquil',
} as ColaboradorMarketplace

const servicios: ServicioProfesional[] = [
  {
    id: 'srv-1', colaboradorId: 'col-1', nombre: 'Revisión tributaria', descripcion: 'Revisión de declaraciones.',
    duracionEstimadaMinutos: 60, tarifaReferencial: 50, modalidad: 'VIRTUAL', activo: true,
  },
  {
    id: 'srv-2', colaboradorId: 'col-1', nombre: 'Plan financiero', descripcion: 'Plan anual.',
    duracionEstimadaMinutos: 90, tarifaReferencial: 80, modalidad: 'PRESENCIAL', activo: true,
  },
]

const disponibilidad: MarketplaceAvailabilityResponse = {
  zona_horaria: 'America/Guayaquil',
  fecha_desde: '2026-10-05',
  fecha_hasta: '2026-11-04',
  dias: [
    {
      fecha: '2026-10-06',
      slots: [
        { hora_inicio: '09:00:00', hora_fin: '10:00:00', ocupado: false },
        { hora_inicio: '10:00:00', hora_fin: '11:00:00', ocupado: true },
      ],
    },
    { fecha: '2026-10-07', slots: [{ hora_inicio: '15:00:00', hora_fin: '16:00:00', ocupado: false }] },
  ],
}

const reserva: MarketplaceReservationResponse = {
  id: 'sol-1', servicio_id: 'srv-1', estado: 'PENDIENTE_PAGO', fecha_preferida: '2026-10-06',
  hora_preferida: '09:00:00', descripcion: 'Necesito revisar mi IVA.', monto_cotizado: '50.00', moneda: 'USD',
  hold_expira_at: '2026-10-04T15:10:00Z', created_at: '2026-10-04T15:00:00Z',
}

const pago = {
  id: 'pay-1', estado: 'PENDIENTE' as const, monto: '50.00', moneda: 'USD' as const, comision_porcentaje: '10.00',
  comision: '5.00', neto_profesional: '45.00', proveedor: 'SAFE_MOCK' as const,
  fecha_intento: '2026-10-04T15:00:00Z', fecha_confirmacion: null, contacto_liberado_at: null,
}

const pendiente: MarketplacePaymentStatusResponse = {
  solicitud_id: 'sol-1', solicitud_estado: 'PENDIENTE_PAGO', hold_expira_at: reserva.hold_expira_at,
  hold_vigente: true, simulacion_permitida: true, pago,
}

const enviada: MarketplacePaymentStatusResponse = {
  ...pendiente, solicitud_estado: 'ENVIADA',
  pago: { ...pago, estado: 'APROBADO', fecha_confirmacion: '2026-10-04T15:01:00Z' },
}

type Usuario = ReturnType<typeof userEvent.setup>

function montar(onCerrar = vi.fn()) {
  render(<ReservaModal abierto profesional={profesional} servicios={servicios} onCerrar={onCerrar} />)
  return onCerrar
}

async function irAAgenda(user: Usuario) {
  await user.click(screen.getByRole('button', { name: 'Continuar' }))
  await screen.findByRole('group', { name: 'Fechas disponibles' })
}

async function completarAgenda(user: Usuario) {
  const horarios = screen.getByRole('group', { name: 'Horarios disponibles' })
  await user.click(within(horarios).getAllByRole('button').find((boton) => !boton.hasAttribute('disabled'))!)
  await user.type(screen.getByLabelText(/Describe tu necesidad/), 'Necesito revisar mi IVA.')
  await user.click(screen.getByRole('button', { name: 'Revisar solicitud' }))
}

describe('ReservaModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getMarketplaceAvailability).mockResolvedValue(disponibilidad)
    vi.mocked(createMarketplaceReservation).mockResolvedValue(reserva)
    vi.mocked(createMarketplaceCheckoutIntent).mockResolvedValue(pendiente)
    vi.mocked(getMarketplacePaymentStatus).mockResolvedValue(pendiente)
    vi.mocked(simulateMarketplacePaymentEvent).mockResolvedValue(enviada)
  })

  it('preselecciona el primer servicio y pide su disponibilidad al continuar', async () => {
    const user = userEvent.setup()
    montar()
    expect(screen.getByRole('button', { name: /Revisión tributaria/ })).toHaveAttribute('aria-pressed', 'true')
    await irAAgenda(user)
    expect(getMarketplaceAvailability).toHaveBeenCalledWith('col-1', { serviceId: 'srv-1', dias: 30 })
  })

  it('lleva el foco al título del paso nuevo', async () => {
    const user = userEvent.setup()
    montar()
    await irAAgenda(user)
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Elige fecha y hora preferidas' })).toHaveFocus(),
    )
  })

  it('cambiar de servicio pide la disponibilidad del servicio nuevo', async () => {
    const user = userEvent.setup()
    montar()
    await user.click(screen.getByRole('button', { name: /Plan financiero/ }))
    await irAAgenda(user)
    expect(getMarketplaceAvailability).toHaveBeenLastCalledWith('col-1', { serviceId: 'srv-2', dias: 30 })
  })

  it('exige hora y descripción antes de revisar, y deshabilita los horarios ocupados', async () => {
    const user = userEvent.setup()
    montar()
    await irAAgenda(user)
    const horarios = screen.getByRole('group', { name: 'Horarios disponibles' })
    expect(within(horarios).getAllByRole('button').some((boton) => boton.hasAttribute('disabled'))).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Revisar solicitud' }))
    expect(screen.getByText('Elige una hora disponible para continuar.')).toBeInTheDocument()
    expect(screen.getByText('Describe brevemente tu necesidad para continuar.')).toBeInTheDocument()
  })

  it('envía la solicitud, muestra el pago y termina en éxito con el pago simulado', async () => {
    const user = userEvent.setup()
    const onCerrar = montar()
    await irAAgenda(user)
    await completarAgenda(user)

    expect(await screen.findByRole('heading', { name: 'Confirma tu solicitud' })).toBeInTheDocument()
    expect(screen.getByText('Andes Contables')).toBeInTheDocument()
    expect(screen.getByText('Necesito revisar mi IVA.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    expect(await screen.findByRole('heading', { name: 'Confirma el pago de tu solicitud' })).toBeInTheDocument()
    expect(createMarketplaceReservation).toHaveBeenCalledWith(
      'col-1',
      { servicio_id: 'srv-1', fecha_preferida: '2026-10-06', hora_preferida: '09:00', descripcion: 'Necesito revisar mi IVA.' },
      expect.any(String),
    )

    await user.click(screen.getByRole('button', { name: 'Simular pago aprobado (SAFE_MOCK)' }))
    expect(await screen.findByRole('heading', { name: 'Solicitud enviada al profesional' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('cierra con Escape', async () => {
    const user = userEvent.setup()
    const onCerrar = montar()
    await user.keyboard('{Escape}')
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Paso 3: `EditarPerfilFoco.test.tsx`.** Cubre el foco del guardado bloqueado, que hoy no prueba ningún test.

```tsx
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  getCurrentUser,
  getMyCollaboratorProfile,
  getMyCollaboratorServices,
  updateMyCollaboratorProfile,
  type CollaboratorProfileDto,
} from '@/api/public'
import { AuthProvider } from '@/auth/AuthContext'
import { PortalDataProvider } from '@/portal/PortalDataContext'
import { EditarPerfilScreen } from './EditarPerfilScreen'

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCurrentUser: vi.fn(),
  getMyCollaboratorProfile: vi.fn(),
  getMyCollaboratorServices: vi.fn(),
  updateMyCollaboratorProfile: vi.fn(),
}))

const perfil: CollaboratorProfileDto = {
  id: 'collaborator-1', nombres: 'Perfil Ada', apellidos: 'Lovelace', correo: 'ada@example.org',
  telefono: '+593999111222', pais: 'Ecuador', ciudad: 'Quito', area_especializacion: 'Finanzas',
  profesion: 'Contadora', trabajo_actual: 'Consultora', numero_licencia: null, entidad_emisora: null,
  credencial_presente: false, disponibilidad_version: 0, horarios_disponibilidad: [], especialidades: [],
  catalogo_especialidades: [], descripcion_profesional: 'Asesora a empresas pequeñas.',
  modalidad_atencion: 'VIRTUAL', pais_atencion: 'Ecuador', ciudad_atencion: 'Quito',
  zona_horaria: 'America/Guayaquil', tarifa_referencial: '92.50', anios_experiencia: 9, cv_presente: true,
  cv_visible: false, estado_disponibilidad: 'NO_DISPONIBLE',
}

async function montar() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/app/perfil/editar']}>
      <AuthProvider>
        <PortalDataProvider>
          <EditarPerfilScreen />
        </PortalDataProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Editar perfil profesional' })
  return user
}

describe('EditarPerfilScreen: foco del guardado bloqueado', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
    vi.mocked(getCurrentUser).mockResolvedValue({
      user: {
        user_id: 'user-1', role: 'COLABORADOR', nombres: 'Auth Ada', apellidos: 'Lovelace',
        email: 'ada@example.org', telefono: '+593999111222', pais: 'Ecuador', ciudad: 'Quito',
        mfa_enabled: false, profile_state: 'ACTIVO', collaborator_id: 'collaborator-1',
        active_company_id: null, permissions: [],
      },
    })
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue(perfil)
    vi.mocked(getMyCollaboratorServices).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 })
  })

  it('lleva el foco a Información personal cuando faltan los nombres', async () => {
    const user = await montar()
    await user.clear(screen.getByLabelText('Nombres'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByText('No se pudo guardar. Revisa: Información personal.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Información personal' })).toHaveFocus())
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()
  })

  it('lleva el foco a Credenciales cuando la licencia está incompleta', async () => {
    const user = await montar()
    await user.type(screen.getByLabelText('Número de licencia'), 'LIC-123')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByText('No se pudo guardar. Revisa: Credenciales.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Credenciales' })).toHaveFocus())
  })
})
```

- [ ] **Paso 4: correr los tres tests contra el código actual.**

Ejecutar: `npm run test:run:ci -- EmpresaRegistrarScreen.test ReservaModal.test EditarPerfilFoco`
Esperado: todos PASS. Si alguno falla, el problema está en el test (selector, texto o mock): corregirlo **sin tocar las pantallas** y anotar el ajuste en el ledger. Después, mutar una línea de cada pantalla (por ejemplo, borrar `setStructureId('')` o cambiar `pasoTitleRef` del paso 2 por `null`) y confirmar que el test correspondiente falla; revertir con `git checkout`.

- [ ] **Paso 5: test temporal de snapshots del DOM** (`src/lote6-dom.snapshot.test.tsx`). Reutiliza los mismos fixtures: copiar en este archivo los bloques `vi.mock`, fixtures y helpers de los Pasos 1 a 3, renombrando lo que choque (`perfil`, `montar`, `elegir`, `Usuario`), y agregar la normalización de ids de React. Cada estado guarda `container.innerHTML` normalizado:

```tsx
// TEMPORAL — lote 6. No se commitea: se borra junto con src/__snapshots__ al cerrar el lote.
function normalizar(html: string) {
  // useId depende de la posición en el árbol; partir componentes cambia los ids sin cambiar el DOM.
  return html.replace(/:[rR][0-9a-zA-Z]*:/g, ':id:')
}
```

Estados a capturar, cada uno con `expect(normalizar(container.innerHTML)).toMatchSnapshot('<nombre>')`:
- Perfil: `perfil-inicial` (tras cargar) y `perfil-bloqueado` (Nombres vacío + "Guardar cambios").
- Empresa: `empresa-paso1`, `empresa-paso1-errores` ("Siguiente" vacío), `empresa-paso2`, `empresa-paso3`, `empresa-revision`.
- Reserva: `reserva-paso1`, `reserva-paso2`, `reserva-paso2-errores` ("Revisar solicitud" vacío), `reserva-paso3`, `reserva-pago`, `reserva-exito`. Para la reserva se captura `document.body.innerHTML` en lugar de `container.innerHTML` (el modal no usa portal, pero así se cubre igual que el resto si algún día lo hace).

Ejecutar: `npm run test:run:ci -- lote6-dom -u`
Esperado: PASS y `src/__snapshots__/lote6-dom.snapshot.test.tsx.snap` creado con 13 snapshots. Volver a ejecutar sin `-u`: PASS (los snapshots son deterministas). Si no lo son (horas, UUIDs), ampliar `normalizar` y repetir.

---

### Tarea 2: dividir `EditarPerfilScreen`

**Archivos:**
- Crear: `frontend/src/portal/components/FieldError.tsx` (lo usan esta tarea y la 3).
- Crear en `frontend/src/portal/colaborador/perfil/editar/`: `formulario.ts`, `DisponibilidadSolicitudesSeccion.tsx`, `FotoPerfilSeccion.tsx`, `InformacionPersonalSeccion.tsx`, `InformacionProfesionalSeccion.tsx`, `CvSeccion.tsx`, `CredencialesSeccion.tsx`, `BarraGuardado.tsx`.
- Modificar: `frontend/src/portal/colaborador/perfil/EditarPerfilScreen.tsx`.

**Interfaces:**
- Produce:
  - `FieldError({ message }: { message?: string })` en `@/portal/components/FieldError`.
  - `formulario.ts`: `export type FormularioPerfil`, `export type ActualizarCampo = <K extends keyof FormularioPerfil>(clave: K, valor: FormularioPerfil[K]) => void`, y con `export` las constantes `PAISES`, `CIUDADES_ECUADOR`, `MODALIDADES`, `ZONAS_HORARIAS`, `MAX_FOTO_BYTES`, `MAX_ARCHIVO_BYTES` y las funciones `construirFormulario`, `formulariosIguales`, `especialidadesIguales`, `horariosIguales`, `nombreArchivoDesdeUrl`, `validarInformacionPersonal`, `validarInformacionProfesional`, `construirActualizacionPerfil`.

Los rangos de líneas son los de `EditarPerfilScreen.tsx` en `694279f`; confirmarlos con `grep -n` antes de mover. Todo bloque JSX se mueve **literal**, salvo las sustituciones que indica cada paso.

- [ ] **Paso 1: `FieldError.tsx`.** Copia literal de `EditarPerfilScreen.tsx:263-270` con `export`:

```tsx
export function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="mt-1.5 text-xs font-semibold text-destructive">
      {message}
    </p>
  )
}
```

- [ ] **Paso 2: `formulario.ts`.** Mover las líneas 31-261 (tipo, constantes y funciones puras, con sus comentarios) y agregar `export` a cada declaración listada en Interfaces, más `ActualizarCampo`. Imports:

```ts
import type { AuthUser } from '@/auth/AuthContext'
import type { CollaboratorProfilePatch } from '@/api/public'
import type {
  ColaboradorMarketplace,
  EspecialidadColaboradorRelacion,
  HorarioDisponibilidad,
  ModalidadAtencion,
} from '@/portal/types'
```

- [ ] **Paso 3: secciones.** Un archivo por sección, cada uno con un único export. Los `ref` de los `<input type="file">` (solo sirven para abrir el selector) pasan al componente; los encabezados que usa el guardado bloqueado llegan por props.

| Archivo | Líneas | Props | Sustituciones |
|---|---|---|---|
| `DisponibilidadSolicitudesSeccion.tsx` | 555-594 | `{ estado: FormularioPerfil['estadoDisponibilidad']; onToggle: () => void }` | `formulario.estadoDisponibilidad` → `estado`; el cuerpo de `onCheckedChange` → `onToggle` |
| `FotoPerfilSeccion.tsx` | 606-637 (fieldset + `<p>` en un fragmento) | `{ fotoPerfilUrl?: string; iniciales: string; error?: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void }` | `formulario.fotoPerfilUrl` → `fotoPerfilUrl`; `inicialesDeNombre(...)` → `iniciales`; `handleFotoChange` → `onChange`; `errorFoto` → `error`; `const fotoInputRef = useRef<HTMLInputElement>(null)` dentro |
| `InformacionPersonalSeccion.tsx` | 640-728 | `{ formulario: FormularioPerfil; errores: Record<string, string>; actualizar: ActualizarCampo; headingRef: RefObject<HTMLHeadingElement> }` | `informacionPersonalHeadingRef` → `headingRef` |
| `InformacionProfesionalSeccion.tsx` | 731-904 | mismas que la anterior | `informacionProfesionalHeadingRef` → `headingRef` |
| `CvSeccion.tsx` | 919-949 (fieldset + `<p>` en un fragmento) | `{ error?: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void }` | `handleCvChange` → `onChange`; `errorCv` → `error`; `cvInputRef` dentro |
| `CredencialesSeccion.tsx` | 952-1032 (Card + `<p>` en un fragmento) | `{ formulario: FormularioPerfil; errores: Record<string, string>; actualizar: ActualizarCampo; headingRef: RefObject<HTMLHeadingElement>; credencialPresente: boolean; nombreArchivo?: string; error?: string; onArchivoChange: (e: ChangeEvent<HTMLInputElement>) => void; onQuitarArchivo: () => void }` | `credencialesHeadingRef` → `headingRef`; `colaboradorPerfil.credencialPresente` → `credencialPresente`; `nombreArchivoCredencial` → `nombreArchivo`; `errorCredencial` → `error`; `handleCredencialChange` → `onArchivoChange`; `handleQuitarCredencial` → `onQuitarArchivo`; `credencialInputRef` dentro |
| `BarraGuardado.tsx` | 1044-1063 | `{ seccionesBloqueando: string[]; errorGuardado: string \| null; guardando: boolean; onCancelar: () => void; onGuardar: () => void }` | `handleCancelar` → `onCancelar`; `handleGuardar` → `onGuardar` |

Cada archivo importa solo lo que usa (`Card`, `Input`, `Label`, `Select*`, `Switch`, `Textarea`, `Button`, `FileText`, `FieldError`, `formatEstadoDisponibilidad`, `formatModalidadEtiqueta`, constantes de `./formulario`). Ejemplo completo del más chico:

```tsx
import { Button } from '@/components/ui/button'

export function BarraGuardado({
  seccionesBloqueando,
  errorGuardado,
  guardando,
  onCancelar,
  onGuardar,
}: {
  seccionesBloqueando: string[]
  errorGuardado: string | null
  guardando: boolean
  onCancelar: () => void
  onGuardar: () => void
}) {
  return (
    <div className="sticky bottom-0 flex flex-col gap-2.5 border-t border-line bg-background py-3.5">
      {seccionesBloqueando.length > 0 && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-semibold text-destructive">
          No se pudo guardar. Revisa: {seccionesBloqueando.join(', ')}.
        </p>
      )}
      {errorGuardado && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-semibold text-destructive">
          No se guardaron los cambios. {errorGuardado}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="button" onClick={onGuardar} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </div>
    </div>
  )
}
```

- [ ] **Paso 4: actualizar `EditarPerfilScreen.tsx`.** Conserva `EditarPerfilScreen`, `EditarPerfilForm`, todo el estado, los efectos y los handlers. Borra lo movido y los `useRef` de los tres inputs de archivo. Tipar `actualizar` como `ActualizarCampo`. En el JSX, cada bloque movido se reemplaza por su componente, en el mismo lugar y con el mismo comentario `{/* 13.x … */}` encima:

```tsx
      <DisponibilidadSolicitudesSeccion
        estado={formulario.estadoDisponibilidad}
        onToggle={() =>
          actualizar(
            'estadoDisponibilidad',
            formulario.estadoDisponibilidad === 'DISPONIBLE' ? 'NO_DISPONIBLE' : 'DISPONIBLE',
          )
        }
      />
      {/* … banner "Tienes cambios sin guardar" sin cambios … */}
      {/* 13.1 Foto */}
      <FotoPerfilSeccion
        fotoPerfilUrl={formulario.fotoPerfilUrl}
        iniciales={inicialesDeNombre(`${formulario.nombres} ${formulario.apellidos}`)}
        error={errorFoto}
        onChange={handleFotoChange}
      />
      {/* 13.2 Información personal */}
      <InformacionPersonalSeccion formulario={formulario} errores={errores} actualizar={actualizar} headingRef={informacionPersonalHeadingRef} />
      {/* 13.3 Información profesional */}
      <InformacionProfesionalSeccion formulario={formulario} errores={errores} actualizar={actualizar} headingRef={informacionProfesionalHeadingRef} />
      {/* 13.6 Especialidades y 13.7 Servicios: sin cambios */}
      {/* 13.4 CV */}
      <CvSeccion error={errorCv} onChange={handleCvChange} />
      {/* 13.5 Credenciales */}
      <CredencialesSeccion
        formulario={formulario}
        errores={errores}
        actualizar={actualizar}
        headingRef={credencialesHeadingRef}
        credencialPresente={colaboradorPerfil.credencialPresente}
        nombreArchivo={nombreArchivoCredencial}
        error={errorCredencial}
        onArchivoChange={handleCredencialChange}
        onQuitarArchivo={handleQuitarCredencial}
      />
      {/* 13.8 Disponibilidad: sin cambios */}
      <BarraGuardado
        seccionesBloqueando={seccionesBloqueando}
        errorGuardado={errorGuardado}
        guardando={guardando}
        onCancelar={handleCancelar}
        onGuardar={handleGuardar}
      />
```

- [ ] **Paso 5: verificar.**

Ejecutar: `npx tsc -b && npm run test:run:ci -- EditarPerfil lote6-dom`
Esperado: tipos OK; `EditarPerfilScreen.test` y `EditarPerfilFoco` PASS; snapshots `perfil-*` PASS (los de empresa y reserva también, porque no se tocaron). `wc -l EditarPerfilScreen.tsx`: por debajo de ~400 líneas.

---

### Tarea 3: dividir `EmpresaRegistrarScreen`

**Archivos:**
- Crear en `frontend/src/portal/empresa/registrar/`: `wizard.ts`, `PasosIndicador.tsx`, `PasoDatosGenerales.tsx`, `PasoDatosFiscales.tsx`, `PasoContacto.tsx`, `PasoRevision.tsx`.
- Modificar: `frontend/src/portal/empresa/EmpresaRegistrarScreen.tsx`.

**Interfaces:**
- Consume: `FieldError` de la Tarea 2.
- Produce: `wizard.ts` exporta `WizardStep`, `FormDraft`, `EMPTY_DRAFT`, `STEPS`, `validateStep1`, `validateStep2`, `validateStep3`, `buildIniciales` (líneas 19-74 movidas literal, con `export`).

- [ ] **Paso 1: `wizard.ts`.** Mover las líneas 19-74 con `export` en cada declaración. Import: `import type { Empresa } from '@/portal/types'`.

- [ ] **Paso 2: pasos.** Un archivo por paso, un export por archivo. Se mueve el `<div>` **interior** de cada `{step === N && (…)}`; la condición queda en la pantalla.

| Archivo | Líneas | Props | Sustituciones |
|---|---|---|---|
| `PasosIndicador.tsx` | 275-294 | `{ step: WizardStep }` | importa `STEPS` |
| `PasoDatosGenerales.tsx` | 308-400 | `{ draft: FormDraft; errors: Record<string, string>; catalogs: CompanyOnboardingCatalogs \| null; structureId: string; rucValidationMessage: string; onGeneralChange: (patch: Partial<FormDraft['general']>) => void; onNombreChange: (valor: string) => void; onRucChange: (valor: string) => void; onTipoContribuyenteChange: (valor: Empresa['general']['tipoContribuyente']) => void; onStructureChange: (id: string) => void }` | `updateGeneral` → `onGeneralChange`; `setDraft((d) => ({ ...d, nombre: e.target.value }))` → `onNombreChange(e.target.value)`; igual para `ruc` → `onRucChange`; el cuerpo de `onValueChange` del tipo → `onTipoContribuyenteChange(v as Empresa['general']['tipoContribuyente'])`; `setStructureId` → `onStructureChange` |
| `PasoDatosFiscales.tsx` | 404-480 | `{ fiscal: FormDraft['fiscal']; errors: Record<string, string>; catalogs: CompanyOnboardingCatalogs \| null; onFiscalChange: (patch: Partial<FormDraft['fiscal']>) => void }` | `draft.fiscal` → `fiscal`; `updateFiscal` → `onFiscalChange`; `SI_NO_OPTIONS` desde `../empresa-form-options` |
| `PasoContacto.tsx` | 484-571 | `{ draft: FormDraft; errors: Record<string, string>; catalogs: CompanyOnboardingCatalogs \| null; onContactoChange: (patch: Partial<FormDraft['contacto']>) => void; onRepresentanteChange: (patch: Partial<FormDraft['representante']>) => void; onUbicacionChange: (patch: Partial<FormDraft['ubicacion']>) => void }` | `updateContacto` → `onContactoChange`; `updateRepresentante` → `onRepresentanteChange`; `updateUbicacion` → `onUbicacionChange` |
| `PasoRevision.tsx` | 575-614, más `ReviewGroup` (76-90) sin exportar | `{ draft: FormDraft }` | ninguna |

- [ ] **Paso 3: actualizar la pantalla.** Conserva todo el estado, el efecto de catálogos, `handleNext`, `handleBack`, `handleConfirmar` y los `update*`. El JSX queda:

```tsx
      <PasosIndicador step={step} />
      {/* … estado de carga y error de catálogos sin cambios … */}
      <Card as="section" className="p-5">
        <h2 className="text-lg font-semibold">{STEPS[step - 1].label}</h2>

        {step === 1 && (
          <PasoDatosGenerales
            draft={draft}
            errors={errors}
            catalogs={catalogs}
            structureId={structureId}
            rucValidationMessage={rucValidationMessage}
            onGeneralChange={updateGeneral}
            onNombreChange={(nombre) => setDraft((d) => ({ ...d, nombre }))}
            onRucChange={(ruc) => setDraft((d) => ({ ...d, ruc }))}
            onTipoContribuyenteChange={(tipoContribuyente) => {
              updateGeneral({ tipoContribuyente })
              setStructureId('')
            }}
            onStructureChange={setStructureId}
          />
        )}
        {step === 2 && (
          <PasoDatosFiscales fiscal={draft.fiscal} errors={errors} catalogs={catalogs} onFiscalChange={updateFiscal} />
        )}
        {step === 3 && (
          <PasoContacto
            draft={draft}
            errors={errors}
            catalogs={catalogs}
            onContactoChange={updateContacto}
            onRepresentanteChange={updateRepresentante}
            onUbicacionChange={updateUbicacion}
          />
        )}
        {step === 4 && <PasoRevision draft={draft} />}

        {/* … botones Atrás / Siguiente / Registrar y submitError sin cambios … */}
      </Card>
```

Borrar de la pantalla `FieldError` local (pasa a no usarse) y los imports que queden sin uso (`Input`, `Label`, `Select*`, `SI_NO_OPTIONS`).

- [ ] **Paso 4: verificar.**

Ejecutar: `npx tsc -b && npm run test:run:ci -- EmpresaRegistrarScreen lote6-dom`
Esperado: PASS, snapshots `empresa-*` idénticos. `wc -l EmpresaRegistrarScreen.tsx`: por debajo de ~250 líneas.

---

### Tarea 4: dividir las vistas no-pago de `ReservaModal`

**Archivos:**
- Crear en `frontend/src/portal/marketplace/reserva/`: `tipos.ts`, `ResumenSolicitud.tsx`, `ProgresoReserva.tsx`, `PasoServicio.tsx`, `PasoAgenda.tsx`, `PasoConfirmar.tsx`, `ReservaExito.tsx`.
- Modificar: `frontend/src/portal/marketplace/ReservaModal.tsx`.

**Interfaces:**
- Produce:
  - `tipos.ts`: `export type PasoReserva = 1 | 2 | 3 | 'PAGO' | 'EXITO'` y `export type SlotReserva = { horaInicio: string; horaFin: string; ocupado: boolean }`.
  - `ResumenSolicitud.tsx`: `export type ResumenSolicitudProps` (líneas 59-67) y `export function ResumenSolicitud` (84-148), literal.

- [ ] **Paso 1: `tipos.ts` y `ResumenSolicitud.tsx`.** Mover literal. `ResumenSolicitud` importa los íconos `Briefcase`, `Building2`, `Calendar`, `Clock`, `formatUSD`, `nombreCompleto` y los formateadores que usa.

- [ ] **Paso 2: vistas.** Un export por archivo. El título de cada paso recibe el `ref` por la prop `tituloRef` (no se usa `forwardRef`; React 18 no pasa `ref` como prop a componentes función).

| Archivo | Líneas | Props | Sustituciones |
|---|---|---|---|
| `ProgresoReserva.tsx` | `PASOS` (69-73) + 619-647 | `{ paso: PasoReserva }` | ninguna; la condición `paso !== 'EXITO'` queda en el modal |
| `PasoServicio.tsx` | 653-706 | `{ tituloRef: RefObject<HTMLHeadingElement>; servicios: ServicioProfesional[]; servicioId: string; onSeleccionar: (id: string) => void }` | `pasoTitleRef` → `tituloRef`; `seleccionarServicio` → `onSeleccionar` |
| `PasoAgenda.tsx` | 710-869 | `{ tituloRef: RefObject<HTMLHeadingElement>; fechaGroupRef: RefObject<HTMLDivElement>; horaGroupRef: RefObject<HTMLDivElement>; descripcionRef: RefObject<HTMLTextAreaElement>; zonaHoraria: string; cargando: boolean; errorDisponibilidad: boolean; onReintentar: () => void; fechasDisponibles: string[]; fechaSeleccionada: string; onSeleccionarFecha: (fecha: string) => void; slots: SlotReserva[]; horaSeleccionada: string; onSeleccionarHora: (hora: string) => void; descripcion: string; onDescripcionChange: (valor: string) => void; errorFecha: boolean; errorHora: boolean; errorDescripcion: boolean; errorEnvio: string }` | `pasoTitleRef` → `tituloRef`; `availability?.zona_horaria ?? colaborador.zonaHoraria` → `zonaHoraria`; `cargandoDisponibilidad` → `cargando`; `setReintentoDisponibilidad((value) => value + 1)` → `onReintentar()`; `seleccionarFecha` → `onSeleccionarFecha`; cuerpo del `onClick` del slot → `onSeleccionarHora(slot.horaInicio)`; cuerpo del `onChange` del textarea → `onDescripcionChange(event.target.value)` |
| `PasoConfirmar.tsx` | 873-897 | `{ tituloRef: RefObject<HTMLHeadingElement>; resumen: ResumenSolicitudProps; errorEnvio: string }` | `pasoTitleRef` → `tituloRef`; `<ResumenSolicitud … />` → `<ResumenSolicitud {...resumen} />` |
| `ReservaExito.tsx` | 901-929 | `{ tituloRef: RefObject<HTMLHeadingElement>; resumen: ResumenSolicitudProps }` | igual que `PasoConfirmar` |

- [ ] **Paso 3: actualizar el modal.** Los dos handlers que hoy están en línea pasan a funciones del modal, con el mismo cuerpo:

```tsx
  const seleccionarHora = (hora: string) => {
    setHoraSeleccionada(hora)
    setErrorEnvio('')
    setIdempotencyKey(crypto.randomUUID())
    setClavePago(crypto.randomUUID())
  }

  const cambiarDescripcion = (valor: string) => {
    setDescripcion(valor)
    setIdempotencyKey(crypto.randomUUID())
    setClavePago(crypto.randomUUID())
  }
```

El cuerpo del modal queda:

```tsx
          {paso !== 'EXITO' && <ProgresoReserva paso={paso} />}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {paso === 1 && (
            <PasoServicio tituloRef={pasoTitleRef} servicios={servicios} servicioId={servicioId} onSeleccionar={seleccionarServicio} />
          )}

          {paso === 2 && servicioSeleccionado && (
            <PasoAgenda
              tituloRef={pasoTitleRef}
              fechaGroupRef={fechaGroupRef}
              horaGroupRef={horaGroupRef}
              descripcionRef={descripcionRef}
              zonaHoraria={availability?.zona_horaria ?? colaborador.zonaHoraria}
              cargando={cargandoDisponibilidad}
              errorDisponibilidad={errorDisponibilidad}
              onReintentar={() => setReintentoDisponibilidad((value) => value + 1)}
              fechasDisponibles={fechasDisponibles}
              fechaSeleccionada={fechaSeleccionada}
              onSeleccionarFecha={seleccionarFecha}
              slots={slots}
              horaSeleccionada={horaSeleccionada}
              onSeleccionarHora={seleccionarHora}
              descripcion={descripcion}
              onDescripcionChange={cambiarDescripcion}
              errorFecha={errorFecha}
              errorHora={errorHora}
              errorDescripcion={errorDescripcion}
              errorEnvio={errorEnvio}
            />
          )}

          {paso === 3 && servicioSeleccionado && slotSeleccionado && (
            <PasoConfirmar
              tituloRef={pasoTitleRef}
              resumen={{
                empresaNombre: empresaActiva.nombre,
                colaborador,
                servicio: servicioSeleccionado,
                fecha: fechaSeleccionada,
                horaInicio: slotSeleccionado.horaInicio,
                horaFin: slotSeleccionado.horaFin,
                descripcion: descripcionLimpia,
              }}
              errorEnvio={errorEnvio}
            />
          )}

          {paso === 'EXITO' && servicioSeleccionado && solicitudCreada && (
            <ReservaExito
              tituloRef={pasoTitleRef}
              resumen={{
                empresaNombre: empresaOrigenNombre,
                colaborador,
                servicio: servicioResumen ?? servicioSeleccionado,
                fecha: fechaResumen,
                horaInicio: horaResumen,
                horaFin: horaFinResumen,
                descripcion: descripcionResumen,
              }}
            />
          )}

          {/* paso === 'PAGO': sección SAFE_MOCK sin cambios, sigue usando <ResumenSolicitud> importado */}
        </div>
        {/* footer sin cambios */}
```

`PasoReserva` se importa desde `./reserva/tipos`. Borrar los imports que queden sin uso (`Briefcase`, `Building2`, `Calendar`, `formatMetaServicio`, `formatFechaDisponible`, `formatRangoHorario`, `formatDuracion`, `formatModalidad`, `Textarea`, etc.; `tsc` con `noUnusedLocals` los señala).

- [ ] **Paso 4: verificar.**

Ejecutar: `npx tsc -b && npm run test:run:ci -- ReservaModal lote6-dom && npx eslint src/portal/marketplace`
Esperado: PASS, snapshots `reserva-*` idénticos; ESLint con los mismos 3 avisos de `ReservaModal.tsx` (los efectos no cambiaron) y ninguno nuevo en `reserva/`. `wc -l ReservaModal.tsx`: por debajo de ~700 líneas (la sección de pago y el footer se quedan).

---

### Tarea 5: verificación completa, limpieza y commit del lote 6

- [ ] **Paso 1: snapshots finales.**

Ejecutar: `npm run test:run:ci -- lote6-dom`
Esperado: 13/13 PASS sin `-u`.

- [ ] **Paso 2: borrar el test temporal y sus snapshots.**

```bash
rm src/lote6-dom.snapshot.test.tsx
rm -r src/__snapshots__
git status --short   # no debe quedar ninguno de los dos
```

- [ ] **Paso 3: verificación local.**

```bash
npm run test:run:ci
npm run lint
npm run build:ci
git diff --check
```
Esperado: solo los 8 fallos conocidos de admin TOTP; lint 0 errores y **≤ 58 avisos**; `build:ci` PASS; `git diff --check` limpio.

- [ ] **Paso 4: Playwright de producción**, igual que en el lote 5: backend en `:18000` (`backend/.venv/bin/python -m uvicorn app.main:app --host localhost --port 18000`), `npm run preview:ci` en `:15173` con `SAFE_API_PROXY_TARGET=http://localhost:18000`, y:

```bash
SAFE_PLAYWRIGHT_EXTERNAL_SERVERS=1 SAFE_PLAYWRIGHT_PRODUCTION=1 \
  SAFE_PLAYWRIGHT_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx playwright test
```
Esperado: 34 pasan, 18 se saltan y falla solo `email-verification` (el entorno). Revisar en particular `marketplace-search` (reserva completa con `SAFE_MOCK` y conflicto de slot) y `collaborator-profile` / `collaborator-availability` (edición del perfil). Apagar los servidores al terminar.

- [ ] **Paso 5: commit.**

```bash
git fetch origin
git status -sb   # si origin/main avanzó y toca estos archivos: detenerse e informar
git add src/portal/components/FieldError.tsx \
  src/portal/colaborador/perfil/EditarPerfilScreen.tsx src/portal/colaborador/perfil/EditarPerfilFoco.test.tsx \
  src/portal/colaborador/perfil/editar \
  src/portal/empresa/EmpresaRegistrarScreen.tsx src/portal/empresa/EmpresaRegistrarScreen.test.tsx \
  src/portal/empresa/registrar \
  src/portal/marketplace/ReservaModal.tsx src/portal/marketplace/ReservaModal.test.tsx \
  src/portal/marketplace/reserva \
  ../docs/superpowers/plans/2026-10-04-frontend-refactor-lote-6.md
git status       # confirmar que STATUS_BOARD.md y los snapshots NO están en stage
git commit -m "refactor(frontend): dividir pantallas grandes en subcomponentes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
