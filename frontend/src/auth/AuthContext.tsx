import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiRequestError } from '@/api/client'
import { getCurrentUser, logoutAccount, type CompanyOnboardingPlanCode, type CompanyOnboardingState, type SessionUser } from '@/api/public'

export type AppRole = 'EMPRESA' | 'COLABORADOR' | 'ADMIN'

export type AuthUser = {
  userId?: string
  role: AppRole
  nombres: string
  apellidos: string
  correo: string
  telefono: string
  pais: string
  ciudad: string
  iniciales: string
  mfaHabilitado: boolean
  collaboratorId?: string
  activeCompanyId?: string
  permissions?: string[]
  profileState?: string
  onboardingState?: CompanyOnboardingState
  onboardingPlanCode?: CompanyOnboardingPlanCode
}

type AuthContextValue = {
  user: AuthUser | null
  isLoading: boolean
  /** No se pudo confirmar la sesión porque el servicio no respondió (no es «sin sesión»). */
  serviceUnavailable: boolean
  retrySession: () => void
  login: (user: AuthUser) => void
  /** `redirectTo` fija adónde lleva RequireAuth tras un cierre voluntario. */
  logout: (options?: { redirectTo?: string }) => Promise<void>
  signOutRedirect: string | null
  updateUser: (patch: Partial<Pick<AuthUser, 'nombres' | 'apellidos' | 'correo' | 'telefono' | 'pais' | 'ciudad' | 'activeCompanyId' | 'onboardingState' | 'onboardingPlanCode'>>) => void
  toggleMfa: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

function calcularIniciales(nombres: string, apellidos: string): string {
  const inicial = (valor: string) => valor.trim().charAt(0).toUpperCase()
  return `${inicial(nombres)}${inicial(apellidos)}`
}

export function mapSessionUser(user: SessionUser): AuthUser {
  return {
    userId: user.user_id,
    role: user.role,
    nombres: user.nombres,
    apellidos: user.apellidos,
    correo: user.email,
    telefono: user.telefono,
    pais: user.pais,
    ciudad: user.ciudad,
    iniciales: calcularIniciales(user.nombres, user.apellidos),
    mfaHabilitado: user.mfa_enabled,
    collaboratorId: user.collaborator_id ?? undefined,
    activeCompanyId: user.active_company_id ?? undefined,
    permissions: user.permissions,
    profileState: user.profile_state,
    onboardingState: user.role === 'EMPRESA' ? (user.onboarding_state ?? 'COMPLETADO') : 'COMPLETADO',
    onboardingPlanCode: user.role === 'EMPRESA' ? (user.onboarding_plan_code ?? undefined) : undefined,
  }
}

type SessionLookup = AuthUser | null | 'unavailable'

let currentSessionRequest: Promise<SessionLookup> | null = null

/** Un 5xx o un fallo de red no prueban que no haya sesión: no se debe mandar al login. */
function isServiceFailure(error: unknown): boolean {
  if (error instanceof ApiRequestError) return error.status === 0 || error.status >= 500
  return error instanceof TypeError
}

function loadCurrentSession(): Promise<SessionLookup> {
  if (!currentSessionRequest) {
    currentSessionRequest = getCurrentUser()
      .then((response): SessionLookup => (response.user ? mapSessionUser(response.user) : null))
      .catch((error: unknown): SessionLookup => (isServiceFailure(error) ? 'unavailable' : null))
      .finally(() => {
        currentSessionRequest = null
      })
  }
  return currentSessionRequest
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [serviceUnavailable, setServiceUnavailable] = useState(false)
  const [lookupAttempt, setLookupAttempt] = useState(0)
  const [signOutRedirect, setSignOutRedirect] = useState<string | null>(null)
  const [cierre, setCierre] = useState<{ estado: 'enviando' | 'error'; redirectTo?: string } | null>(null)
  const enviandoCierre = useRef(false)
  const authFlowVersion = useRef(0)

  useEffect(() => {
    let mounted = true
    const version = authFlowVersion.current
    loadCurrentSession().then((current) => {
      if (!mounted || version !== authFlowVersion.current) return
      setServiceUnavailable(current === 'unavailable')
      setUser(current === 'unavailable' ? null : current)
      setIsLoading(false)
    })
    return () => {
      mounted = false
    }
  }, [lookupAttempt])

  const retrySession = useCallback(() => {
    setIsLoading(true)
    setLookupAttempt((attempt) => attempt + 1)
  }, [])

  const login = (nextUser: AuthUser) => {
    authFlowVersion.current += 1
    setSignOutRedirect(null)
    setServiceUnavailable(false)
    setUser(nextUser)
    setIsLoading(false)
  }

  const logout = async (options?: { redirectTo?: string }) => {
    if (enviandoCierre.current) return
    enviandoCierre.current = true
    authFlowVersion.current += 1
    const redirectTo = options?.redirectTo
    setCierre({ estado: 'enviando', redirectTo })
    setUser(null)
    try {
      await logoutAccount()
    } catch (error) {
      if (!(error instanceof ApiRequestError && error.status === 401)) {
        setCierre({ estado: 'error', redirectTo })
        return
      }
    } finally {
      enviandoCierre.current = false
    }
    setSignOutRedirect(redirectTo ?? null)
    setServiceUnavailable(false)
    setIsLoading(false)
    setCierre(null)
  }

  const updateUser = useCallback((
    patch: Partial<Pick<AuthUser, 'nombres' | 'apellidos' | 'correo' | 'telefono' | 'pais' | 'ciudad' | 'activeCompanyId' | 'onboardingState' | 'onboardingPlanCode'>>,
  ) => {
    setUser((current) => {
      if (!current) return current
      const nombres = patch.nombres ?? current.nombres
      const apellidos = patch.apellidos ?? current.apellidos
      return { ...current, ...patch, iniciales: calcularIniciales(nombres, apellidos) }
    })
  }, [])

  const toggleMfa = () => {
    setUser((current) => (current ? { ...current, mfaHabilitado: !current.mfaHabilitado } : current))
  }

  if (cierre) {
    return (
      <main className="mx-auto mt-24 max-w-md p-6 text-center">
        {cierre.estado === 'enviando' ? (
          <p role="status" className="font-semibold text-ink-900">Cerrando sesión…</p>
        ) : (
          <>
            <div role="alert">
              <p className="font-semibold text-ink-900">No pudimos confirmar el cierre de sesión.</p>
              <p className="mt-2 text-sm text-ink-700">Tu sesión puede seguir activa. Revisa tu conexión y vuelve a intentarlo.</p>
            </div>
            <button
              type="button"
              className="mt-4 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink-900"
              onClick={() => { void logout({ redirectTo: cierre.redirectTo }) }}
            >
              Reintentar cierre de sesión
            </button>
          </>
        )}
      </main>
    )
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, serviceUnavailable, retrySession, login, logout, signOutRedirect, updateUser, toggleMfa }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
