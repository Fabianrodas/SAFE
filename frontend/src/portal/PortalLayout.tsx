import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Sidebar } from './components/Sidebar'
import { Topbar } from './components/Topbar'
import { PORTAL_SHELL_ID, useTemaPreferencia } from './configuracion/useTemaPreferencia'
import { MobileNavigationDrawer } from './components/MobileNavigationDrawer'
import { usePortalData } from './PortalDataContext'
import { useSincronizarModoGuiado } from './useModoGuiado'
import { useAuth } from '@/auth/AuthContext'
import { OnboardingGate } from './onboarding/OnboardingGate'
import { OnboardingWalkthrough } from './onboarding/OnboardingWalkthrough'

export function PortalLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { isReadOnlyTour, companyContextUnavailable, companyContextLoading } = usePortalData()
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const isCompanyRegistration = location.pathname === '/app/empresa/registrar'
  const isSettings = location.pathname.startsWith('/app/configuracion')
  const isTourSimulator = location.pathname === '/app/simulador'
  const isOnboardingPlan = location.pathname === '/app/onboarding/plan'
  const onboardingState = user?.role === 'EMPRESA' ? user.onboardingState ?? 'COMPLETADO' : 'COMPLETADO'
  const primeraVisitaTourKey = user?.role === 'EMPRESA' && onboardingState === 'PENDIENTE_TOUR'
    ? `safe.portal.tour-inicial.${encodeURIComponent(user.userId ?? user.correo)}`
    : undefined
  const isOnboarding = onboardingState !== 'COMPLETADO'
  const mainRef = useRef<HTMLElement>(null)
  const readOnlyMain =
    (companyContextLoading && !isOnboardingPlan && !isCompanyRegistration) ||
    (isReadOnlyTour && !isCompanyRegistration && !isSettings && !isTourSimulator && !isOnboardingPlan) ||
    (companyContextUnavailable && !isOnboardingPlan && !isCompanyRegistration)

  useEffect(() => {
    if (readOnlyMain) mainRef.current?.setAttribute('inert', '')
    else mainRef.current?.removeAttribute('inert')
  }, [readOnlyMain])
  // Aplica el tema guardado apenas se monta el portal, sin depender de que el usuario
  // visite Configuración primero.
  useTemaPreferencia(primeraVisitaTourKey)
  useSincronizarModoGuiado()

  return (
    <div id={PORTAL_SHELL_ID} className="flex min-h-screen bg-background text-ink-900" style={{ fontSize: 14 }}>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMenu={() => setMobileMenuOpen(true)} />
        {(isReadOnlyTour || companyContextUnavailable || companyContextLoading || isOnboarding) && (
          <aside
            role="status"
            className={`mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm sm:mx-6 lg:mx-8 ${
              isReadOnlyTour || isOnboarding
                ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-brand/25 dark:bg-card dark:text-ink-900'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <span>
              {onboardingState === 'PENDIENTE_TOUR'
                ? 'Modo Tour: conoce las principales herramientas de SAFE antes de escoger un plan.'
                : onboardingState === 'PENDIENTE_PLAN'
                  ? 'Modo Tour: explora SAFE con datos de ejemplo y escoge el plan que mejor se ajuste a tu empresa.'
                  : onboardingState === 'PENDIENTE_EMPRESA'
                    ? 'Tu plan de prueba ya está seleccionado. Completa el registro para abrir tu espacio de empresa.'
                    : companyContextLoading
                      ? 'Verificando tu empresa…'
                      : isReadOnlyTour && isCompanyRegistration
                        ? 'Estás registrando una empresa para salir del modo Tour; esta acción sí guardará datos.'
                        : isReadOnlyTour
                          ? 'Modo Tour: todos los datos son ficticios y referenciales. Las acciones están deshabilitadas.'
                          : 'No pudimos confirmar los datos de tu empresa. El portal está en solo lectura; vuelve a intentarlo.'}
            </span>
            {(isReadOnlyTour || isOnboarding) && !isCompanyRegistration && (
              <button
                type="button"
                onClick={() => navigate(
                  onboardingState === 'PENDIENTE_PLAN'
                    ? '/app/onboarding/plan'
                    : onboardingState === 'PENDIENTE_TOUR'
                      ? '/app/dashboard?walkthrough=first&step=0'
                      : onboardingState === 'PENDIENTE_EMPRESA'
                        ? '/app/empresa/registrar'
                        : '/app/empresa/registrar',
                )}
                className="min-h-10 rounded-lg bg-navy-700 px-3.5 font-semibold text-white dark:bg-navy-600"
              >
                {onboardingState === 'PENDIENTE_PLAN' ? 'Escoge tu plan ideal' : onboardingState === 'PENDIENTE_TOUR' ? 'Continuar recorrido' : 'Registrar empresa'}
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
            <OnboardingGate><Outlet /></OnboardingGate>
          </div>
        </main>
      </div>
      <MobileNavigationDrawer open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
      <OnboardingWalkthrough />
    </div>
  )
}
