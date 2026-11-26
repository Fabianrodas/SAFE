import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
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

let currentSessionRequest: Promise<AuthUser | null> | null = null

function loadCurrentSession(): Promise<AuthUser | null> {
  if (!currentSessionRequest) {
    currentSessionRequest = getCurrentUser()
      .then((response) => mapSessionUser(response.user))
      .catch(() => null)
      .finally(() => {
        currentSessionRequest = null
      })
  }
  return currentSessionRequest
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [signOutRedirect, setSignOutRedirect] = useState<string | null>(null)
  const authFlowVersion = useRef(0)

  useEffect(() => {
    let mounted = true
    const version = authFlowVersion.current
    loadCurrentSession().then((current) => {
      if (!mounted || version !== authFlowVersion.current) return
      setUser(current)
      setIsLoading(false)
    })
    return () => {
      mounted = false
    }
  }, [])

  const login = (nextUser: AuthUser) => {
    authFlowVersion.current += 1
    setSignOutRedirect(null)
    setUser(nextUser)
    setIsLoading(false)
  }

  const logout = async (options?: { redirectTo?: string }) => {
    authFlowVersion.current += 1
    try {
      // Primero se invalida la sesión en el servidor: si la UI redirigiera antes,
      // la navegación podría cancelar el POST y la cookie seguiría siendo válida.
      await logoutAccount()
    } catch {
      // Una caída de red no debe conservar la identidad en memoria del navegador.
    } finally {
      // Destino y usuario en el mismo render: RequireAuth decide sin competir con
      // una navegación en transición.
      setSignOutRedirect(options?.redirectTo ?? null)
      setUser(null)
    }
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

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, signOutRedirect, updateUser, toggleMfa }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
