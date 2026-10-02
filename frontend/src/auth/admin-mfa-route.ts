import type { AppRole } from './AuthContext'

export const ADMIN_MFA_SETUP_PATH = '/app/configuracion'

export function shouldRedirectAdminToMfaSetup(
  role: AppRole | undefined,
  mfaEnabled: boolean | undefined,
  pathname: string,
): boolean {
  return role === 'ADMIN' && !mfaEnabled && pathname !== ADMIN_MFA_SETUP_PATH
}
