import { describe, expect, it } from 'vitest'
import { shouldRedirectAdminToMfaSetup } from './admin-mfa-route'

describe('ruta de enrolamiento MFA para administradores', () => {
  it('fuerza a ADMIN sin MFA a la configuración propia', () => {
    expect(shouldRedirectAdminToMfaSetup('ADMIN', false, '/app/dashboard')).toBe(true)
    expect(shouldRedirectAdminToMfaSetup('ADMIN', false, '/app/admin/usuarios')).toBe(true)
    expect(shouldRedirectAdminToMfaSetup('ADMIN', false, '/app/configuracion')).toBe(false)
  })

  it('no redirige a cuentas protegidas ni a otros roles', () => {
    expect(shouldRedirectAdminToMfaSetup('ADMIN', true, '/app/dashboard')).toBe(false)
    expect(shouldRedirectAdminToMfaSetup('EMPRESA', false, '/app/dashboard')).toBe(false)
    expect(shouldRedirectAdminToMfaSetup('COLABORADOR', false, '/app/configuracion')).toBe(false)
  })
})
