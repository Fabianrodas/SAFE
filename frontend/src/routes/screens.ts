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
export const CajaScreen = lazy(() => import('@/portal/caja/CajaScreen').then((m) => ({ default: m.CajaScreen })))
export const NuevaCargaScreen = lazy(() => import('@/portal/financiero/NuevaCargaScreen').then((m) => ({ default: m.NuevaCargaScreen })))
export const SubirEstadosScreen = lazy(() => import('@/portal/financiero/subir/SubirEstadosScreen').then((m) => ({ default: m.SubirEstadosScreen })))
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
export const OnboardingPlanScreen = lazy(() => import('@/portal/onboarding/OnboardingPlanScreen').then((m) => ({ default: m.OnboardingPlanScreen })))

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
