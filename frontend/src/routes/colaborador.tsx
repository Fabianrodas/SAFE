import { Route } from 'react-router-dom'
import { RoleRoute } from './RoleRoute'
import {
  EditarPerfilScreen,
  PerfilColaboradorScreen,
  SolicitudesScreen,
  TodasLasResenasScreen,
  VistaPreviaPerfilScreen,
} from './screens'

export const colaboradorRoutes = (
  <>
    <Route path="perfil" element={<RoleRoute allow={['COLABORADOR']}><PerfilColaboradorScreen /></RoleRoute>} />
    <Route path="perfil/editar" element={<RoleRoute allow={['COLABORADOR']}><EditarPerfilScreen /></RoleRoute>} />
    <Route path="perfil/vista-previa" element={<RoleRoute allow={['COLABORADOR']}><VistaPreviaPerfilScreen /></RoleRoute>} />
    <Route path="perfil/resenas" element={<RoleRoute allow={['COLABORADOR']}><TodasLasResenasScreen /></RoleRoute>} />
    <Route path="solicitudes" element={<RoleRoute allow={['COLABORADOR']}><SolicitudesScreen /></RoleRoute>} />
    <Route path="solicitudes/:solicitudId" element={<RoleRoute allow={['COLABORADOR']}><SolicitudesScreen /></RoleRoute>} />
  </>
)
