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
import { AppErrorBoundary } from '@/components/AppErrorBoundary'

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
      <AppErrorBoundary>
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
                <RoleRoute allow={['EMPRESA', 'COLABORADOR', 'ADMIN']}>
                  <NotificacionesScreen />
                </RoleRoute>
              }
            />
            {empresaRoutes}
            <Route path="configuracion" element={<ConfiguracionResolver />} />
            <Route path="configuracion/cuenta" element={<EditarCuentaResolver />} />
            <Route path="tutoriales" element={<TutorialesResolver />} />
            <Route path="*" element={<Navigate to="/app/dashboard" replace />} />
          </Route>
        </Route>
        <Route path="/*" element={<PublicLayout />} />
      </Routes>
      </AppErrorBoundary>
    </>
  )
}
