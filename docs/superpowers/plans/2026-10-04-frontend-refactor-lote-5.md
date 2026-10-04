# Refactor del frontend — Lote 5: rutas por portal con carga diferida

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** sacar las rutas de `App.tsx` (632 líneas) a `src/routes/`, con un archivo por portal, y cargar las pantallas con `React.lazy` para partir el chunk principal (hoy `index-*.js` pesa ~1.2 MB).

**Arquitectura:** las pantallas se declaran como componentes `lazy` en un módulo `.ts` sin JSX (`routes/screens.ts`), así ESLint no suma avisos de `only-export-components`. Cada portal exporta un fragmento de `<Route>` como constante; React Router v6 aplana los fragmentos dentro de `<Routes>`. Un `Suspense` con fallback `sr-only` se ubica **dentro** de los layouts (ruta sin `path` bajo `/app` y alrededor del `<Routes>` público), así el shell del portal, la Navbar y el Footer no desaparecen mientras carga un chunk.

**Stack:** React 18, React Router 6.30, TypeScript, Vite, Vitest y Testing Library (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-10-03-frontend-refactor-design.md` (sección 4, primer punto).

## Restricciones globales

- No tocar: `portal/data/semilla-portal.ts`, `portal/admin/data/semilla.json`, `PortalDataContext.tsx`, `AdminDataContext.tsx`, `ReservaModal.tsx`, `MetodosPagoScreen.tsx`, `plan/catalogo.ts`, `portal/indicadores/*`, `AdminAuditScreen.tsx`, `AdminIncidentDrawer.tsx`, `AdminSecurityAlertsContext.tsx`. Este lote solo cambia **desde dónde se importan**; esos archivos no se editan.
- Se mantienen las rutas, los textos, los `data-testid`, las props públicas y el orden de los guards (`RequireAuth` → `PortalProviderByRole` → `PortalLayout` → `RoleRoute`).
- Cero cambio visual. El fallback es `sr-only`, como el de `RequireAuth`.
- La landing (`/`: `Hero`, `FeatureHighlightsSection`, `ModulesSection`, `PlansSection`, `ReasonsSection`), `Navbar`, `Footer` y el shell del portal (`PortalLayout`, `PortalDataProvider`, `AdminMfaRouteGuard`, `AdminDataBoundary`, `RequireAuth`) siguen con import estático.
- Los tests existentes no se modifican.
- Commit en español, prefijo `refactor(frontend):`, termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No commitear `SAFE-backend-production-roadmap/STATUS_BOARD.md` (cambios locales del usuario).
- Comandos desde `frontend/`. Tests: `npm run test:run:ci -- <filtro>`. **Línea base de lint: 0 errores y 58 avisos** (medida el 2026-10-04 tras el lote 4).
- `git fetch origin` hecho el 2026-10-04: `origin/main` no avanzó (local va 6 commits adelante).

## Foco de revisión

1. **Rol sin permiso** (`COLABORADOR` en `/app/plan`): redirige a `/app/dashboard` y muestra el dashboard de su rol. Lo cubre el test de la Tarea 1.
2. **Ruta desconocida dentro de `/app`**: cae en el dashboard. Lo cubre la Tarea 1.
3. **El shell sigue visible mientras carga la pantalla**: el `Suspense` va dentro del layout. Lo cubre la Tarea 1 (`portal-layout` presente junto a la pantalla).
4. **Sesión ausente en ruta profunda** (`/app/dashboard` sin usuario): termina en el login. Lo cubre la Tarea 1.
5. **Fallo al descargar un chunk** (deploy nuevo con una pestaña vieja abierta): sin `ErrorBoundary`, `lazy` lanza y la app queda en blanco. Hoy ese caso no existe porque todo va en un bundle. **Fuera de alcance de este lote** (sería un cambio de comportamiento); se informa al usuario como riesgo conocido al cerrar el lote.

---

### Tarea 1: test de caracterización del enrutado

Se escribe **antes** de mover nada y debe pasar contra el `App.tsx` actual. Después del refactor tiene que seguir pasando sin cambios: es la red que asegura que las rutas, los guards y los resolvers se comportan igual.

**Archivos:**
- Crear: `frontend/src/App.test.tsx`

**Interfaces:**
- Consume: `App` (export default de `src/App.tsx`), `AuthUser` de `@/auth/AuthContext`.
- Produce: nada que usen otras tareas; solo la red de seguridad.

- [ ] **Paso 1: escribir el test.**

```tsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Outlet } from 'react-router-dom'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/auth/AuthContext'
import App from './App'

const auth: { user: AuthUser | null; isLoading: boolean } = { user: null, isLoading: false }

function Passthrough({ children }: { children: ReactNode }) {
  return <>{children}</>
}

vi.mock('@/auth/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/auth/AuthContext')>()),
  useAuth: () => ({ ...auth, login: vi.fn(), logout: vi.fn() }),
}))
vi.mock('@/portal/PortalLayout', () => ({
  PortalLayout: () => (
    <div data-testid="portal-layout">
      <Outlet />
    </div>
  ),
}))
vi.mock('@/portal/PortalDataContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/portal/PortalDataContext')>()),
  PortalDataProvider: Passthrough,
}))
vi.mock('@/auth/AdminMfaRouteGuard', () => ({ AdminMfaRouteGuard: Passthrough }))
vi.mock('@/portal/admin/AdminDataBoundary', () => ({ AdminDataBoundary: Passthrough }))
vi.mock('@/portal/dashboard/DashboardScreen', () => ({
  DashboardScreen: () => <h1>dashboard empresa</h1>,
}))
vi.mock('@/portal/colaborador/dashboard/CollaboratorDashboardScreen', () => ({
  CollaboratorDashboardScreen: () => <h1>dashboard colaborador</h1>,
}))
vi.mock('@/portal/plan/PlanScreen', () => ({ PlanScreen: () => <h1>pantalla plan</h1> }))
vi.mock('@/portal/admin/configuracion/AdminSettingsScreen', () => ({
  AdminSettingsScreen: () => <h1>configuracion admin</h1>,
}))

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

function asRole(role: AuthUser['role']) {
  auth.user = { role } as AuthUser
}

describe('App: enrutado', () => {
  beforeEach(() => {
    auth.user = null
    auth.isLoading = false
  })

  it('muestra una página pública y actualiza el título del documento', async () => {
    renderAt('/terminos')
    expect(await screen.findByRole('heading', { name: 'Términos y Condiciones' })).toBeInTheDocument()
    expect(document.title).toBe('Términos y condiciones SAFE')
  })

  it('manda al login si no hay sesión en una ruta del portal', async () => {
    renderAt('/app/dashboard')
    expect(await screen.findByRole('heading', { name: 'Bienvenido de vuelta' })).toBeInTheDocument()
  })

  it('muestra la pantalla permitida dentro del shell del portal', async () => {
    asRole('EMPRESA')
    renderAt('/app/plan')
    expect(await screen.findByRole('heading', { name: 'pantalla plan' })).toBeInTheDocument()
    expect(screen.getByTestId('portal-layout')).toBeInTheDocument()
  })

  it('redirige al dashboard del rol cuando la ruta no está permitida', async () => {
    asRole('COLABORADOR')
    renderAt('/app/plan')
    expect(await screen.findByRole('heading', { name: 'dashboard colaborador' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'pantalla plan' })).not.toBeInTheDocument()
  })

  it('redirige al dashboard ante una ruta desconocida del portal', async () => {
    asRole('EMPRESA')
    renderAt('/app/no-existe')
    expect(await screen.findByRole('heading', { name: 'dashboard empresa' })).toBeInTheDocument()
  })

  it('resuelve la configuración según el rol', async () => {
    asRole('ADMIN')
    renderAt('/app/configuracion')
    expect(await screen.findByRole('heading', { name: 'configuracion admin' })).toBeInTheDocument()
  })
})
```

- [ ] **Paso 2: ejecutarlo contra el `App.tsx` actual.**

Ejecutar: `npm run test:run:ci -- src/App.test.tsx`
Esperado: 6/6 PASS. Si alguno falla, el problema está en el test (un mock incompleto o un texto distinto), no en `App`: corregir el test hasta que pase **sin tocar `App.tsx`**. Si un módulo importado por las pantallas reales rompe en jsdom, agregar su mock en el mismo estilo `importOriginal` y anotar por qué.

- [ ] **Paso 3:** no se commitea por separado; va en el commit del lote (Tarea 3).

---

### Tarea 2: mover las rutas a `src/routes/` con carga diferida

**Archivos:**
- Crear: `frontend/src/routes/screens.ts` — todas las pantallas `lazy` (sin JSX).
- Crear: `frontend/src/routes/LazyBoundary.tsx` — `Suspense` con el fallback.
- Crear: `frontend/src/routes/RoleRoute.tsx`
- Crear: `frontend/src/routes/resolvers.tsx` — resolvers por rol y `PortalProviderByRole`.
- Crear: `frontend/src/routes/public.tsx` — `PublicLayout` con sus rutas.
- Crear: `frontend/src/routes/empresa.tsx`, `frontend/src/routes/colaborador.tsx`, `frontend/src/routes/admin.tsx` — fragmentos de rutas.
- Modificar: `frontend/src/App.tsx` (queda con `DocumentTitle`, el árbol `/app` y las rutas compartidas).

**Interfaces:**
- Consume: el test de la Tarea 1.
- Produce:
  - `screens.ts`: una constante `lazy` por pantalla, con **el mismo nombre** que el export original (`PlanScreen`, `AdminUsersScreen`, `LoginPage`, …).
  - `LazyBoundary({ children }: { children: ReactNode })`.
  - `RoleRoute({ allow, children }: { allow: AppRole[]; children: ReactNode })`.
  - `DashboardResolver`, `TutorialesResolver`, `ConfiguracionResolver`, `EditarCuentaResolver`, `PortalProviderByRole({ children })`.
  - `PublicLayout()`.
  - `empresaRoutes`, `colaboradorRoutes`, `adminRoutes`: `JSX.Element` (fragmento de `<Route>`).

- [ ] **Paso 1: crear `src/routes/screens.ts`.** Cada pantalla se carga con `lazy` adaptando su export con nombre a `default`. Se escribe una por una (sin helper genérico: un helper tipado exigiría `ComponentType<any>`, que `typescript-eslint` marca como error).

```ts
import { lazy } from 'react'

// Las pantallas se cargan bajo demanda para partir el bundle por portal.
// Vive en un .ts sin JSX para no mezclar componentes y constantes en un
// mismo módulo (react-refresh/only-export-components).

// Público
export const ComoFuncionaSection = lazy(() => import('@/components/ComoFuncionaSection').then((m) => ({ default: m.ComoFuncionaSection })))
export const PlanesPage = lazy(() => import('@/components/PlanesPage').then((m) => ({ default: m.PlanesPage })))
export const AcercaDePage = lazy(() => import('@/components/AcercaDePage').then((m) => ({ default: m.AcercaDePage })))
export const TrabajaConSafePage = lazy(() => import('@/components/TrabajaConSafePage').then((m) => ({ default: m.TrabajaConSafePage })))
export const PostulacionPage = lazy(() => import('@/components/PostulacionPage').then((m) => ({ default: m.PostulacionPage })))
export const LoginPage = lazy(() => import('@/components/LoginPage').then((m) => ({ default: m.LoginPage })))
export const ForgotPasswordPage = lazy(() => import('@/components/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })))
export const ResetPasswordPage = lazy(() => import('@/components/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })))
export const ActivateCollaboratorPage = lazy(() => import('@/components/ActivateCollaboratorPage').then((m) => ({ default: m.ActivateCollaboratorPage })))
export const SignupPage = lazy(() => import('@/components/SignupPage').then((m) => ({ default: m.SignupPage })))
export const ContactoPage = lazy(() => import('@/components/ContactoPage').then((m) => ({ default: m.ContactoPage })))
export const TerminosPage = lazy(() => import('@/components/TerminosPage').then((m) => ({ default: m.TerminosPage })))
export const PrivacidadPage = lazy(() => import('@/components/PrivacidadPage').then((m) => ({ default: m.PrivacidadPage })))

// Compartidas entre roles
export const NotificacionesScreen = lazy(() => import('@/portal/components/NotificacionesScreen').then((m) => ({ default: m.NotificacionesScreen })))
export const EditarCuentaScreen = lazy(() => import('@/portal/configuracion/EditarCuentaScreen').then((m) => ({ default: m.EditarCuentaScreen })))

// Empresa
export const DashboardScreen = lazy(() => import('@/portal/dashboard/DashboardScreen').then((m) => ({ default: m.DashboardScreen })))
export const AlertasScreen = lazy(() => import('@/portal/components/AlertasScreen').then((m) => ({ default: m.AlertasScreen })))
export const EmpresaScreen = lazy(() => import('@/portal/empresa/EmpresaScreen').then((m) => ({ default: m.EmpresaScreen })))
export const EmpresaRegistrarScreen = lazy(() => import('@/portal/empresa/EmpresaRegistrarScreen').then((m) => ({ default: m.EmpresaRegistrarScreen })))
export const EmpresaEditarScreen = lazy(() => import('@/portal/empresa/EmpresaEditarScreen').then((m) => ({ default: m.EmpresaEditarScreen })))
export const FinancieroScreen = lazy(() => import('@/portal/financiero/FinancieroScreen').then((m) => ({ default: m.FinancieroScreen })))
export const NuevaCargaScreen = lazy(() => import('@/portal/financiero/NuevaCargaScreen').then((m) => ({ default: m.NuevaCargaScreen })))
export const DetalleRegistroScreen = lazy(() => import('@/portal/financiero/DetalleRegistroScreen').then((m) => ({ default: m.DetalleRegistroScreen })))
export const CompararPeriodosScreen = lazy(() => import('@/portal/financiero/CompararPeriodosScreen').then((m) => ({ default: m.CompararPeriodosScreen })))
export const IndicadoresScreen = lazy(() => import('@/portal/indicadores/IndicadoresScreen').then((m) => ({ default: m.IndicadoresScreen })))
export const IndicadoresPrincipalesScreen = lazy(() => import('@/portal/indicadores/IndicadoresPrincipalesScreen').then((m) => ({ default: m.IndicadoresPrincipalesScreen })))
export const TodosIndicadoresScreen = lazy(() => import('@/portal/indicadores/TodosIndicadoresScreen').then((m) => ({ default: m.TodosIndicadoresScreen })))
export const CompararIndicadoresScreen = lazy(() => import('@/portal/indicadores/CompararIndicadoresScreen').then((m) => ({ default: m.CompararIndicadoresScreen })))
export const ObligacionesScreen = lazy(() => import('@/portal/obligaciones/ObligacionesScreen').then((m) => ({ default: m.ObligacionesScreen })))
export const DetalleObligacionScreen = lazy(() => import('@/portal/obligaciones/DetalleObligacionScreen').then((m) => ({ default: m.DetalleObligacionScreen })))
export const SimuladorScreen = lazy(() => import('@/portal/simulador/SimuladorScreen').then((m) => ({ default: m.SimuladorScreen })))
export const DetalleSimulacionScreen = lazy(() => import('@/portal/simulador/DetalleSimulacionScreen').then((m) => ({ default: m.DetalleSimulacionScreen })))
export const MarketplaceScreen = lazy(() => import('@/portal/marketplace/MarketplaceScreen').then((m) => ({ default: m.MarketplaceScreen })))
export const MisSolicitudesMarketplaceScreen = lazy(() => import('@/portal/marketplace/MisSolicitudesMarketplaceScreen').then((m) => ({ default: m.MisSolicitudesMarketplaceScreen })))
export const PerfilProfesionalScreen = lazy(() => import('@/portal/marketplace/PerfilProfesionalScreen').then((m) => ({ default: m.PerfilProfesionalScreen })))
export const PlanScreen = lazy(() => import('@/portal/plan/PlanScreen').then((m) => ({ default: m.PlanScreen })))
export const AdministrarSuscripcionScreen = lazy(() => import('@/portal/plan/AdministrarSuscripcionScreen').then((m) => ({ default: m.AdministrarSuscripcionScreen })))
export const CambiarPlanScreen = lazy(() => import('@/portal/plan/CambiarPlanScreen').then((m) => ({ default: m.CambiarPlanScreen })))
export const MetodosPagoScreen = lazy(() => import('@/portal/plan/MetodosPagoScreen').then((m) => ({ default: m.MetodosPagoScreen })))
export const HistorialPagosScreen = lazy(() => import('@/portal/plan/HistorialPagosScreen').then((m) => ({ default: m.HistorialPagosScreen })))
export const ConfiguracionScreen = lazy(() => import('@/portal/configuracion/ConfiguracionScreen').then((m) => ({ default: m.ConfiguracionScreen })))
export const TutorialesScreen = lazy(() => import('@/portal/tutoriales/TutorialesScreen').then((m) => ({ default: m.TutorialesScreen })))

// Colaborador
export const CollaboratorDashboardScreen = lazy(() => import('@/portal/colaborador/dashboard/CollaboratorDashboardScreen').then((m) => ({ default: m.CollaboratorDashboardScreen })))
export const CollaboratorSettingsScreen = lazy(() => import('@/portal/colaborador/configuracion/CollaboratorSettingsScreen').then((m) => ({ default: m.CollaboratorSettingsScreen })))
export const CollaboratorTutorialsScreen = lazy(() => import('@/portal/colaborador/tutoriales/CollaboratorTutorialsScreen').then((m) => ({ default: m.CollaboratorTutorialsScreen })))
export const PerfilColaboradorScreen = lazy(() => import('@/portal/colaborador/perfil/PerfilColaboradorScreen').then((m) => ({ default: m.PerfilColaboradorScreen })))
export const EditarPerfilScreen = lazy(() => import('@/portal/colaborador/perfil/EditarPerfilScreen').then((m) => ({ default: m.EditarPerfilScreen })))
export const VistaPreviaPerfilScreen = lazy(() => import('@/portal/colaborador/perfil/VistaPreviaPerfilScreen').then((m) => ({ default: m.VistaPreviaPerfilScreen })))
export const TodasLasResenasScreen = lazy(() => import('@/portal/colaborador/perfil/TodasLasResenasScreen').then((m) => ({ default: m.TodasLasResenasScreen })))
export const SolicitudesScreen = lazy(() => import('@/portal/colaborador/solicitudes/SolicitudesScreen').then((m) => ({ default: m.SolicitudesScreen })))

// Admin
export const AdminDashboardScreen = lazy(() => import('@/portal/admin/dashboard/AdminDashboardScreen').then((m) => ({ default: m.AdminDashboardScreen })))
export const AdminUsersScreen = lazy(() => import('@/portal/admin/usuarios/AdminUsersScreen').then((m) => ({ default: m.AdminUsersScreen })))
export const AdminParametersScreen = lazy(() => import('@/portal/admin/parametros/AdminParametersScreen').then((m) => ({ default: m.AdminParametersScreen })))
export const AdminPlansScreen = lazy(() => import('@/portal/admin/planes/AdminPlansScreen').then((m) => ({ default: m.AdminPlansScreen })))
export const AdminContentScreen = lazy(() => import('@/portal/admin/contenido/AdminContentScreen').then((m) => ({ default: m.AdminContentScreen })))
export const AdminAuditScreen = lazy(() => import('@/portal/admin/auditoria/AdminAuditScreen').then((m) => ({ default: m.AdminAuditScreen })))
export const AdminSecurityAlertsScreen = lazy(() => import('@/portal/admin/auditoria/AdminSecurityAlertsScreen').then((m) => ({ default: m.AdminSecurityAlertsScreen })))
export const AdminTutorialsScreen = lazy(() => import('@/portal/admin/tutoriales/AdminTutorialsScreen').then((m) => ({ default: m.AdminTutorialsScreen })))
export const AdminSettingsScreen = lazy(() => import('@/portal/admin/configuracion/AdminSettingsScreen').then((m) => ({ default: m.AdminSettingsScreen })))
export const AdminEditAccountScreen = lazy(() => import('@/portal/admin/configuracion/AdminEditAccountScreen').then((m) => ({ default: m.AdminEditAccountScreen })))
```

Si Prettier/ESLint del repo exige cortar líneas largas, partir cada `lazy(...)` en varias líneas sin cambiar su contenido.

- [ ] **Paso 2: crear `src/routes/LazyBoundary.tsx`.** El fallback replica el de `RequireAuth`: invisible y anunciado a lectores de pantalla.

```tsx
import { Suspense, type ReactNode } from 'react'

export function LazyBoundary({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div role="status" className="sr-only">Cargando…</div>}>
      {children}
    </Suspense>
  )
}
```

- [ ] **Paso 3: crear `src/routes/RoleRoute.tsx`** moviendo la función sin cambios desde `App.tsx`:

```tsx
import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth, type AppRole } from '@/auth/AuthContext'

export function RoleRoute({ allow, children }: { allow: AppRole[]; children: ReactNode }) {
  const { user } = useAuth()
  if (!user || !allow.includes(user.role)) return <Navigate to="/app/dashboard" replace />
  return <>{children}</>
}
```

- [ ] **Paso 4: crear `src/routes/resolvers.tsx`.** Se mueven `DashboardResolver`, `TutorialesResolver`, `ConfiguracionResolver`, `EditarCuentaResolver` y `PortalProviderByRole` **sin cambios en su cuerpo**, con `export` delante de cada `function`. Imports:

```tsx
import type { ReactNode } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { AdminMfaRouteGuard } from '@/auth/AdminMfaRouteGuard'
import { PortalDataProvider } from '@/portal/PortalDataContext'
import { AdminDataBoundary } from '@/portal/admin/AdminDataBoundary'
import { assertNever } from '@/portal/navigation'
import {
  AdminDashboardScreen,
  AdminEditAccountScreen,
  AdminSettingsScreen,
  AdminTutorialsScreen,
  CollaboratorDashboardScreen,
  CollaboratorSettingsScreen,
  CollaboratorTutorialsScreen,
  ConfiguracionScreen,
  DashboardScreen,
  EditarCuentaScreen,
  TutorialesScreen,
} from './screens'
```

- [ ] **Paso 5: crear `src/routes/empresa.tsx`.** Todas las rutas con `allow={['EMPRESA']}` de `App.tsx`, en el mismo orden y con las mismas rutas, dentro de un fragmento. Usar la forma de una línea para cada ruta. Plantilla con las dos primeras (el resto sigue igual: `alertas`, `empresa`, `empresa/registrar`, `empresa/editar`, `financiero`, `financiero/nuevo`, `financiero/comparar`, `financiero/:id/editar` → `NuevaCargaScreen`, `financiero/:id` → `DetalleRegistroScreen`, `indicadores`, `indicadores/principales`, `indicadores/todos`, `indicadores/comparar`, `obligaciones`, `obligaciones/:id`, `simulador`, `simulador/:id`, `marketplace`, `marketplace/solicitudes` y `marketplace/solicitudes/:id` → `MisSolicitudesMarketplaceScreen`, `marketplace/:id` → `PerfilProfesionalScreen`, `plan`, `plan/suscripcion`, `plan/cambiar`, `plan/metodos-pago`, `plan/historial-pagos`):

```tsx
import { Route } from 'react-router-dom'
import { RoleRoute } from './RoleRoute'
import {
  AlertasScreen,
  EmpresaScreen,
  // … una por cada pantalla de la lista anterior
} from './screens'

export const empresaRoutes = (
  <>
    <Route path="alertas" element={<RoleRoute allow={['EMPRESA']}><AlertasScreen /></RoleRoute>} />
    <Route path="empresa" element={<RoleRoute allow={['EMPRESA']}><EmpresaScreen /></RoleRoute>} />
    {/* … el resto de la lista, en el mismo orden … */}
  </>
)
```

- [ ] **Paso 6: crear `src/routes/colaborador.tsx`** con el mismo patrón y `allow={['COLABORADOR']}`: `perfil`, `perfil/editar`, `perfil/vista-previa`, `perfil/resenas`, `solicitudes`, `solicitudes/:solicitudId` (ambas → `SolicitudesScreen`). Export: `colaboradorRoutes`.

- [ ] **Paso 7: crear `src/routes/admin.tsx`** con `allow={['ADMIN']}`: `admin/usuarios`, `admin/parametros`, `admin/planes-permisos`, `admin/alertas-contenido`, `admin/incidencias-auditoria`, `admin/alertas-seguridad`. Export: `adminRoutes`.

- [ ] **Paso 8: crear `src/routes/public.tsx`.** Mover `NAV_KEY_TO_PATH`, `PATH_TO_NAV_KEY` y `PublicLayout` sin cambios en su lógica; solo el único export es `PublicLayout`. Las pantallas no-landing vienen de `./screens`; `Navbar`, `Footer`, `Hero` y las secciones de la landing se importan de forma estática desde `@/components/...`. Los imports de `@/api/public` y `mapSessionUser`/`useAuth` se mueven aquí. El único cambio de markup es envolver el `<Routes>` público:

```tsx
      {!isAuthPage && <Navbar activePage={activePage} onNavigate={handleNavigate} />}
      <LazyBoundary>
        <Routes>
          {/* … rutas sin cambios … */}
        </Routes>
      </LazyBoundary>
      {!isAuthPage && <Footer onNavigate={handleNavigate} />}
```

- [ ] **Paso 9: reescribir `src/App.tsx`.** Queda con `DocumentTitle` y el árbol `/app`. Las rutas por rol cuelgan de una ruta sin `path` cuyo elemento es el `Suspense`, así `PortalLayout` sigue montado mientras carga la pantalla:

```tsx
import { useEffect } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { RequireAuth } from './auth/RequireAuth'
import { PortalLayout } from './portal/PortalLayout'
import { tituloParaRuta } from './titulos'
import { LazyBoundary } from './routes/LazyBoundary'
import { RoleRoute } from './routes/RoleRoute'
import {
  ConfiguracionResolver,
  DashboardResolver,
  EditarCuentaResolver,
  PortalProviderByRole,
  TutorialesResolver,
} from './routes/resolvers'
import { PublicLayout } from './routes/public'
import { empresaRoutes } from './routes/empresa'
import { colaboradorRoutes } from './routes/colaborador'
import { adminRoutes } from './routes/admin'
import { NotificacionesScreen } from './routes/screens'

function DocumentTitle() {
  const location = useLocation()

  useEffect(() => {
    document.title = tituloParaRuta(location.pathname)
  }, [location.pathname])

  return null
}

export default function App() {
  return (
    <>
      <DocumentTitle />
      <Routes>
        <Route
          path="/app"
          element={
            <RequireAuth>
              <PortalProviderByRole>
                <PortalLayout />
              </PortalProviderByRole>
            </RequireAuth>
          }
        >
          <Route element={<LazyBoundary><Outlet /></LazyBoundary>}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<DashboardResolver />} />
            {adminRoutes}
            {colaboradorRoutes}
            <Route
              path="notificaciones"
              element={
                <RoleRoute allow={['EMPRESA', 'COLABORADOR']}>
                  <NotificacionesScreen />
                </RoleRoute>
              }
            />
            {empresaRoutes}
            <Route path="configuracion" element={<ConfiguracionResolver />} />
            <Route path="configuracion/cuenta" element={<EditarCuentaResolver />} />
            <Route path="tutoriales" element={<TutorialesResolver />} />
            <Route path="*" element={<Navigate to="dashboard" replace />} />
          </Route>
        </Route>
        <Route path="/*" element={<PublicLayout />} />
      </Routes>
    </>
  )
}
```

- [ ] **Paso 10: comprobar que no se perdió ni se duplicó ninguna ruta.** Comparar la lista de `path=` antes y después:

```bash
git show HEAD:frontend/src/App.tsx | grep -o 'path="[^"]*"' | sort > /tmp/rutas-antes.txt
cat src/App.tsx src/routes/*.tsx | grep -o 'path="[^"]*"' | sort > /tmp/rutas-despues.txt
diff /tmp/rutas-antes.txt /tmp/rutas-despues.txt && echo RUTAS_IGUALES
```
Esperado: `RUTAS_IGUALES` (usar el scratchpad en lugar de `/tmp` si el entorno lo indica). Comparar también los pares `path` → pantalla y `allow` revisando el diff a ojo: ninguna ruta puede cambiar de rol.

- [ ] **Paso 11: ejecutar el test de caracterización.**

Ejecutar: `npm run test:run:ci -- src/App.test.tsx`
Esperado: 6/6 PASS, sin cambios en el test.

---

### Tarea 3: verificación completa y commit del lote 5

**Archivos:** los de las Tareas 1 y 2.

- [ ] **Paso 1: verificación local.**

```bash
npm run test:run:ci
npm run lint
npm run build:ci
git diff --check
```
Esperado: todos los tests pasan; lint 0 errores y **≤ 58 avisos**; `build:ci` PASS.

- [ ] **Paso 2: medir el bundle.** Anotar el tamaño del chunk principal y si desaparece el aviso de Vite de chunks > 500 kB:

```bash
ls -S dist/assets/*.js | head -5 | xargs du -h
```
Esperado: `index-*.js` bastante por debajo de los ~1.2 MB actuales. Si el aviso sigue, informar qué chunk lo provoca; **no** agregar `manualChunks` en este lote sin consultarlo.

- [ ] **Paso 3: Playwright de producción**, como en los lotes anteriores (preview y API real, ver `CURRENT_STATE.md`):

```bash
SAFE_PLAYWRIGHT_PRODUCTION=1 npm run test:e2e
```
Esperado: los mismos resultados que la línea base. La config apunta a rutas de Windows (`chrome.exe`, `.venv\Scripts\python.exe`); en macOS hay que exportar `SAFE_PLAYWRIGHT_CHROME` y levantar los servidores aparte con `SAFE_PLAYWRIGHT_EXTERNAL_SERVERS=1`. Si no se puede correr, decirlo explícitamente en el resumen; no darlo por pasado.

- [ ] **Paso 4: commit.**

```bash
git fetch origin
git status -sb   # si origin/main avanzó y toca App.tsx o src/routes: detenerse e informar
git add src/App.tsx src/App.test.tsx src/routes
git status       # confirmar que STATUS_BOARD.md NO está en stage
git commit -m "refactor(frontend): separar rutas por portal con carga diferida

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Paso 5: informar al usuario** los tamaños antes/después del bundle, el conteo de lint, el resultado de Playwright y el riesgo conocido del punto 5 del foco de revisión (fallo de descarga de chunk sin `ErrorBoundary`), para que decida si se aborda en otro lote.
