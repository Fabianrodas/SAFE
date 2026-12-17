import { Navigate, Route } from 'react-router-dom'
import { RoleRoute } from './RoleRoute'
import {
  AdministrarSuscripcionScreen,
  AlertasScreen,
  CambiarPlanScreen,
  // CajaScreen, (CAJA OCULTA)
  CompararIndicadoresScreen,
  CompararPeriodosScreen,
  DetalleObligacionScreen,
  DetalleRegistroScreen,
  DetalleSimulacionScreen,
  EmpresaEditarScreen,
  EmpresaRegistrarScreen,
  EmpresaScreen,
  FinancieroScreen,
  HistorialPagosScreen,
  IndicadoresPrincipalesScreen,
  IndicadoresScreen,
  MarketplaceScreen,
  MetodosPagoScreen,
  MisSolicitudesMarketplaceScreen,
  NuevaCargaScreen,
  OnboardingPlanScreen,
  ObligacionesScreen,
  PerfilProfesionalScreen,
  PlanScreen,
  SimuladorScreen,
  SubirEstadosScreen,
  TodosIndicadoresScreen,
} from './screens'

export const empresaRoutes = (
  <>
    <Route path="onboarding/plan" element={<RoleRoute allow={['EMPRESA']}><OnboardingPlanScreen /></RoleRoute>} />
    <Route path="alertas" element={<RoleRoute allow={['EMPRESA']}><AlertasScreen /></RoleRoute>} />
    <Route path="empresa" element={<RoleRoute allow={['EMPRESA']}><EmpresaScreen /></RoleRoute>} />
    <Route path="empresa/registrar" element={<RoleRoute allow={['EMPRESA']}><EmpresaRegistrarScreen /></RoleRoute>} />
    <Route path="empresa/editar" element={<RoleRoute allow={['EMPRESA']}><EmpresaEditarScreen /></RoleRoute>} />
    <Route path="financiero" element={<RoleRoute allow={['EMPRESA']}><FinancieroScreen /></RoleRoute>} />
    {/*
      CAJA OCULTA (2026-12-17) por recomendación de un usuario. El servidor, las tablas, la
      pantalla y sus pruebas siguen activos. Para reactivarla, busca "CAJA OCULTA" en src:
      descomenta la opción del menú, el botón del dashboard y esta ruta con sus imports, y
      quita la redirección de abajo.
    */}
    {/* <Route path="caja" element={<RoleRoute allow={['EMPRESA']}><CajaScreen /></RoleRoute>} /> */}
    <Route path="caja" element={<Navigate to="/app/dashboard" replace />} />
    <Route path="financiero/nuevo" element={<RoleRoute allow={['EMPRESA']}><NuevaCargaScreen /></RoleRoute>} />
    <Route path="financiero/subir" element={<RoleRoute allow={['EMPRESA']}><SubirEstadosScreen /></RoleRoute>} />
    <Route path="financiero/comparar" element={<RoleRoute allow={['EMPRESA']}><CompararPeriodosScreen /></RoleRoute>} />
    <Route path="financiero/:id/editar" element={<RoleRoute allow={['EMPRESA']}><NuevaCargaScreen /></RoleRoute>} />
    <Route path="financiero/:id" element={<RoleRoute allow={['EMPRESA']}><DetalleRegistroScreen /></RoleRoute>} />
    <Route path="indicadores" element={<RoleRoute allow={['EMPRESA']}><IndicadoresScreen /></RoleRoute>} />
    <Route path="indicadores/principales" element={<RoleRoute allow={['EMPRESA']}><IndicadoresPrincipalesScreen /></RoleRoute>} />
    <Route path="indicadores/todos" element={<RoleRoute allow={['EMPRESA']}><TodosIndicadoresScreen /></RoleRoute>} />
    <Route path="indicadores/comparar" element={<RoleRoute allow={['EMPRESA']}><CompararIndicadoresScreen /></RoleRoute>} />
    <Route path="obligaciones" element={<RoleRoute allow={['EMPRESA']}><ObligacionesScreen /></RoleRoute>} />
    <Route path="obligaciones/:id" element={<RoleRoute allow={['EMPRESA']}><DetalleObligacionScreen /></RoleRoute>} />
    <Route path="simulador" element={<RoleRoute allow={['EMPRESA']}><SimuladorScreen /></RoleRoute>} />
    <Route path="simulador/:id" element={<RoleRoute allow={['EMPRESA']}><DetalleSimulacionScreen /></RoleRoute>} />
    <Route path="marketplace" element={<RoleRoute allow={['EMPRESA']}><MarketplaceScreen /></RoleRoute>} />
    <Route path="marketplace/solicitudes" element={<RoleRoute allow={['EMPRESA']}><MisSolicitudesMarketplaceScreen /></RoleRoute>} />
    <Route path="marketplace/solicitudes/:id" element={<RoleRoute allow={['EMPRESA']}><MisSolicitudesMarketplaceScreen /></RoleRoute>} />
    <Route path="marketplace/:id" element={<RoleRoute allow={['EMPRESA']}><PerfilProfesionalScreen /></RoleRoute>} />
    <Route path="plan" element={<RoleRoute allow={['EMPRESA']}><PlanScreen /></RoleRoute>} />
    <Route path="plan/suscripcion" element={<RoleRoute allow={['EMPRESA']}><AdministrarSuscripcionScreen /></RoleRoute>} />
    <Route path="plan/cambiar" element={<RoleRoute allow={['EMPRESA']}><CambiarPlanScreen /></RoleRoute>} />
    <Route path="plan/metodos-pago" element={<RoleRoute allow={['EMPRESA']}><MetodosPagoScreen /></RoleRoute>} />
    <Route path="plan/historial-pagos" element={<RoleRoute allow={['EMPRESA']}><HistorialPagosScreen /></RoleRoute>} />
  </>
)
