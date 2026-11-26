import { useEffect, useRef, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './components/Sidebar'
import { Topbar } from './components/Topbar'
import { PORTAL_SHELL_ID, useTemaPreferencia } from './configuracion/useTemaPreferencia'
import { MobileNavigationDrawer } from './components/MobileNavigationDrawer'
import { usePortalData } from './PortalDataContext'
import { useSincronizarModoGuiado } from './useModoGuiado'
import { useLocation, useNavigate } from 'react-router-dom'

export function PortalLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { isReadOnlyTour, companyContextUnavailable, companyContextLoading } = usePortalData()
  const location = useLocation()
  const navigate = useNavigate()
  const isCompanyRegistration = location.pathname === '/app/empresa/registrar'
  const isSettings = location.pathname.startsWith('/app/configuracion')
  const isTourSimulator = location.pathname === '/app/simulador'
  const mainRef = useRef<HTMLElement>(null)
  const readOnlyMain =
    companyContextLoading ||
    (isReadOnlyTour && !isCompanyRegistration && !isSettings && !isTourSimulator) ||
    companyContextUnavailable

  useEffect(() => {
    if (readOnlyMain) mainRef.current?.setAttribute('inert', '')
    else mainRef.current?.removeAttribute('inert')
  }, [readOnlyMain])
  // Aplica el tema guardado apenas se monta el portal, sin depender de que el usuario
  // visite Configuración primero.
  useTemaPreferencia()
  useSincronizarModoGuiado()

  return (
    <div id={PORTAL_SHELL_ID} className="flex min-h-screen bg-background text-ink-900" style={{ fontSize: 14 }}>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMenu={() => setMobileMenuOpen(true)} />
        {(isReadOnlyTour || companyContextUnavailable || companyContextLoading) && (
          <aside
            role="status"
            className={`mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm sm:mx-6 lg:mx-8 ${
              isReadOnlyTour && !isCompanyRegistration
                ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-brand/30 dark:bg-card dark:text-ink-700'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <span>
              {companyContextLoading
                ? 'Verificando tu empresa…'
                : isReadOnlyTour && isCompanyRegistration
                  ? 'Estás registrando una empresa para salir del modo Tour; esta acción sí guardará datos.'
                  : isReadOnlyTour
                ? 'Modo Tour: todos los datos son ficticios y referenciales. Las acciones están deshabilitadas.'
                : 'No pudimos confirmar los datos de tu empresa. El portal está en solo lectura; vuelve a intentarlo.'}
            </span>
            {isReadOnlyTour && !isCompanyRegistration && (
              <button
                type="button"
                onClick={() => navigate('/app/empresa/registrar')}
                className="min-h-10 rounded-lg bg-navy-700 px-3.5 font-semibold text-white dark:bg-navy-600"
              >
                Registrar empresa
              </button>
            )}
            {companyContextUnavailable && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-10 rounded-lg border border-amber-700 px-3.5 font-semibold"
              >
                Reintentar
              </button>
            )}
          </aside>
        )}
        <main ref={mainRef} className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div key={location.pathname} className="portal-page-enter mx-auto flex max-w-[1600px] flex-col gap-5">
            <Outlet />
          </div>
        </main>
      </div>
      <MobileNavigationDrawer open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
    </div>
  )
}
