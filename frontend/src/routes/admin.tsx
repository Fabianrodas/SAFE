import { Route } from 'react-router-dom'
import { RoleRoute } from './RoleRoute'
import {
  AdminAuditScreen,
  AdminContentScreen,
  AdminParametersScreen,
  AdminPlansScreen,
  AdminSecurityAlertsScreen,
  AdminUsersScreen,
} from './screens'

export const adminRoutes = (
  <>
    <Route path="admin/usuarios" element={<RoleRoute allow={['ADMIN']}><AdminUsersScreen /></RoleRoute>} />
    <Route path="admin/parametros" element={<RoleRoute allow={['ADMIN']}><AdminParametersScreen /></RoleRoute>} />
    <Route path="admin/planes-permisos" element={<RoleRoute allow={['ADMIN']}><AdminPlansScreen /></RoleRoute>} />
    <Route path="admin/alertas-contenido" element={<RoleRoute allow={['ADMIN']}><AdminContentScreen /></RoleRoute>} />
    <Route path="admin/incidencias-auditoria" element={<RoleRoute allow={['ADMIN']}><AdminAuditScreen /></RoleRoute>} />
    <Route path="admin/alertas-seguridad" element={<RoleRoute allow={['ADMIN']}><AdminSecurityAlertsScreen /></RoleRoute>} />
  </>
)
