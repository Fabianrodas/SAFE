import { CollaboratorMfaSettings } from '@/portal/colaborador/configuracion/CollaboratorMfaSettings'

export function AdminMfaSettings({ enabled }: { enabled: boolean }) {
  return (
    <section aria-labelledby="admin-mfa-title">
      <h3 id="admin-mfa-title" className="text-[14px] font-semibold text-ink-900">
        MFA es obligatorio para administradores
      </h3>
      <p className="mt-1 text-[12.5px] text-ink-500">
        Cada cuenta administrativa confirma el inicio de sesión con un código de una aplicación de autenticación.
      </p>
      <CollaboratorMfaSettings enabled={enabled} allowDisable={false} />
    </section>
  )
}
