import { useCallback, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Navbar } from '@/components/Navbar'
import { PostulacionDraftProvider } from '@/components/PostulacionDraftContext'
import { ContactoDraftProvider } from '@/components/contactoDraftStore'
import { Hero } from '@/components/Hero'
import { FeatureHighlightsSection } from '@/components/FeatureHighlightsSection'
import { ModulesSection } from '@/components/ModulesSection'
import { PlansSection } from '@/components/PlansSection'
import { ReasonsSection } from '@/components/ReasonsSection'
import { Footer } from '@/components/Footer'
import {
  loginAccount,
  registerAccount,
  requestPasswordReset,
  resetPassword,
  activateCollaboratorAccount,
  verifyEmail,
  getLocalEmailRoute,
  type RegistrationRequest,
} from '@/api/public'
import { mapSessionUser, useAuth } from '@/auth/AuthContext'
import {
  clearCompanyPlanIntent,
  getCompanyPlanIntent,
  rememberCompanyPlanIntent,
} from '@/portal/onboarding/planIntent'
import { LazyBoundary } from './LazyBoundary'
import {
  AcercaDePage,
  ActivateCollaboratorPage,
  ComoFuncionaSection,
  ContactoPage,
  ForgotPasswordPage,
  LoginPage,
  PlanesPage,
  PostulacionPage,
  PrivacidadPage,
  ResetPasswordPage,
  SignupPage,
  TerminosPage,
  TrabajaConSafePage,
} from './screens'

const NAV_KEY_TO_PATH: Record<string, string> = {
  inicio: '/',
  como: '/como-funciona',
  planes: '/planes',
  acerca: '/acerca',
  trabaja: '/trabaja-con-safe',
  postulacion: '/postulacion',
  login: '/login',
  recuperar: '/recuperar',
  signup: '/signup',
  contacto: '/contacto',
  terminos: '/terminos',
  privacidad: '/privacidad',
}

const PATH_TO_NAV_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(NAV_KEY_TO_PATH).map(([key, path]) => [path, key]),
)

function rutaDeInicio(user: ReturnType<typeof mapSessionUser>): string {
  if (user.role !== 'EMPRESA') return '/app/dashboard'
  switch (user.onboardingState) {
    case 'PENDIENTE_TOUR': return '/app/dashboard?walkthrough=first&step=0'
    case 'PENDIENTE_PLAN': return '/app/onboarding/plan'
    case 'PENDIENTE_EMPRESA': return '/app/empresa/registrar'
    default: return '/app/dashboard'
  }
}

export function PublicLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const searchParams = new URLSearchParams(location.search)
  const { login, user, isLoading } = useAuth()
  const activePage = PATH_TO_NAV_KEY[location.pathname] ?? 'inicio'
  const isAuthPage = activePage === 'login' || activePage === 'recuperar' || activePage === 'signup' || location.pathname === '/activate-account'

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  useEffect(() => {
    const planCode = new URLSearchParams(location.search).get('plan')
    if (planCode) rememberCompanyPlanIntent(planCode)
  }, [location.search])

  const handleNavigate = (key: string) => {
    const path = NAV_KEY_TO_PATH[key]
    if (path) navigate(path)
  }

  const goToPlanes = () => handleNavigate('planes')
  const goToPostulacion = () => handleNavigate('postulacion')

  function contratarPlan(planCode: string) {
    if (isLoading || !rememberCompanyPlanIntent(planCode)) return

    if (!user) {
      navigate(`/signup?plan=${encodeURIComponent(planCode)}`)
      return
    }

    if (user.role !== 'EMPRESA') {
      clearCompanyPlanIntent()
      navigate('/app/dashboard')
      return
    }

    switch (user.onboardingState) {
      case 'PENDIENTE_TOUR':
        navigate('/app/dashboard?walkthrough=first&step=0')
        break
      case 'PENDIENTE_PLAN':
        navigate('/app/onboarding/plan')
        break
      case 'PENDIENTE_EMPRESA':
        clearCompanyPlanIntent()
        navigate('/app/empresa/registrar')
        break
      default:
        clearCompanyPlanIntent()
        navigate('/app/plan')
    }
  }

  const planActionLabel = isLoading
    ? 'Cargando cuenta…'
    : !user
      ? 'Empezar con este plan'
      : user.role === 'EMPRESA' && user.onboardingState === 'PENDIENTE_EMPRESA'
        ? 'Continuar registro'
        : user.role === 'EMPRESA' && user.onboardingState !== 'COMPLETADO'
          ? 'Continuar con este plan'
          : user.role === 'EMPRESA'
            ? 'Ver mi plan'
            : 'Ir a mi cuenta'
  const handlePlanSelection = isLoading ? undefined : contratarPlan

  async function loginWithPassword(
    correo: string,
    password: string,
    recordarme: boolean,
    mfaCode?: string,
  ) {
    const response = await loginAccount(correo, password, recordarme, mfaCode)
    const authenticatedUser = mapSessionUser(response.user)
    login(authenticatedUser)
    if (
      authenticatedUser.role !== 'EMPRESA'
      || authenticatedUser.onboardingState === 'PENDIENTE_EMPRESA'
      || authenticatedUser.onboardingState === 'COMPLETADO'
    ) {
      clearCompanyPlanIntent()
    }
    const destination = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
    const onboardingPath = rutaDeInicio(authenticatedUser)
    navigate(
      authenticatedUser.role === 'EMPRESA' && authenticatedUser.onboardingState !== 'COMPLETADO'
        ? onboardingPath
        : destination?.startsWith('/app/') ? destination : onboardingPath,
      { replace: true },
    )
  }

  function signupEmpresa(payload: RegistrationRequest) {
    return registerAccount(payload)
  }

  const handleVerificationComplete = useCallback(
    (success: boolean) => {
      const planIntent = getCompanyPlanIntent()
      const planQuery = planIntent ? `&plan=${encodeURIComponent(planIntent)}` : ''
      navigate(
        success
          ? `/signup?verified=1${planQuery}`
          : `/signup?verification_error=1${planQuery}`,
        { replace: true },
      )
    },
    [navigate],
  )

  return (
    <div className="min-h-screen bg-white font-sans text-foreground">
      {!isAuthPage && <Navbar activePage={activePage} onNavigate={handleNavigate} />}
      <ContactoDraftProvider>
        <PostulacionDraftProvider>
          <LazyBoundary>
          <Routes>
            <Route
              path="/"
              element={
                <>
                  <Hero onVerPlanes={goToPlanes} onCrearCuenta={() => handleNavigate('signup')} />
                  <div className="view-tint relative">
                    <FeatureHighlightsSection />
                    <ModulesSection />
                    <PlansSection onVerPlanes={goToPlanes} onContratarPlan={handlePlanSelection} />
                    <ReasonsSection />
                  </div>
                </>
              }
            />
            <Route path="/como-funciona" element={<ComoFuncionaSection />} />
            <Route
              path="/planes"
              element={(
                <PlanesPage
                  onContratarPlan={handlePlanSelection}
                  actionLabel={planActionLabel}
                />
              )}
            />
            <Route path="/acerca" element={<AcercaDePage />} />
            <Route path="/trabaja-con-safe" element={<TrabajaConSafePage onPostular={goToPostulacion} />} />
            <Route
              path="/postulacion"
              element={
                <PostulacionPage
                  onVolver={() => handleNavigate('inicio')}
                  onIrPrivacidad={() => handleNavigate('privacidad')}
                />
              }
            />
            <Route
              path="/contacto"
              element={<ContactoPage onIrPrivacidad={() => handleNavigate('privacidad')} />}
            />
            <Route path="/terminos" element={<TerminosPage />} />
            <Route path="/privacidad" element={<PrivacidadPage />} />
            <Route
              path="/login"
              element={
                <LoginPage
                  onIngresar={loginWithPassword}
                  onRecuperar={() => handleNavigate('recuperar')}
                  onIrInicio={() => handleNavigate('inicio')}
                  onIrCrearCuenta={() => handleNavigate('signup')}
                  passwordChanged={searchParams.get('password_changed') === '1'}
                />
              }
            />
            <Route
              path="/recuperar"
              element={
                <ForgotPasswordPage
                  onVolver={() => handleNavigate('login')}
                  onIrInicio={() => handleNavigate('inicio')}
                  onSolicitar={requestPasswordReset}
                  onAbrirCorreoLocal={import.meta.env.DEV
                    ? async (email) => {
                      const response = await getLocalEmailRoute(email, 'restablecimiento')
                      navigate(response.ruta)
                    }
                    : undefined}
                />
              }
            />
            <Route
              path="/reset-password"
              element={
                <ResetPasswordPage
                  onRestablecer={resetPassword}
                  onIrLogin={() => handleNavigate('login')}
                />
              }
            />
            <Route
              path="/activate-account"
              element={
                <ActivateCollaboratorPage
                  onActivate={activateCollaboratorAccount}
                  onIrLogin={() => handleNavigate('login')}
                />
              }
            />
            <Route
              path="/signup"
              element={
                <SignupPage
                  onCrearCuenta={signupEmpresa}
                  verificationToken={searchParams.get('token') ?? undefined}
                  verificationCompleted={searchParams.get('verified') === '1'}
                  verificationFailed={searchParams.get('verification_error') === '1'}
                  onVerifyEmail={verifyEmail}
                  onVerificationComplete={handleVerificationComplete}
                  onIrLogin={() => {
                    const planIntent = getCompanyPlanIntent()
                    navigate(planIntent ? `/login?plan=${encodeURIComponent(planIntent)}` : '/login')
                  }}
                  onIrInicio={() => handleNavigate('inicio')}
                  onIrTerminos={() => handleNavigate('terminos')}
                  onIrPrivacidad={() => handleNavigate('privacidad')}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </LazyBoundary>
        </PostulacionDraftProvider>
      </ContactoDraftProvider>
      {!isAuthPage && <Footer onNavigate={handleNavigate} />}
    </div>
  )
}
