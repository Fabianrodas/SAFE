import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminMfaSettings } from './AdminMfaSettings'

export function AdminMfaEnrollmentScreen() {
  return (
    <section>
      <AdminPageHeader
        title="Protege tu cuenta administrativa"
        description="Activa la autenticación en dos pasos para continuar al portal de administración."
      />
      <AdminCard className="mt-5 p-4">
        <AdminMfaSettings enabled={false} />
      </AdminCard>
    </section>
  )
}
