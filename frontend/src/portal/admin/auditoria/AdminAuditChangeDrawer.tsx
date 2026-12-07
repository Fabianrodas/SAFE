import type { AdminOperationalAudit } from '@/api/public'
import { AdminDrawer } from '@/portal/admin/components/ui/AdminDrawer'
import { formatDate, titleCase } from '@/portal/admin/lib/format'

function textValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

export function AdminAuditChangeDrawer({
  audit,
  onClose,
}: {
  audit: AdminOperationalAudit | null
  onClose: () => void
}) {
  if (!audit) return null

  const before = audit.valores_anteriores ?? {}
  const after = audit.valores_nuevos ?? {}
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()

  return (
    <AdminDrawer
      open
      title={`Cambio en ${titleCase(audit.tabla_afectada)}`}
      subtitle={`Registro ${audit.registro_id} · ${formatDate(audit.created_at, true)}`}
      onClose={onClose}
    >
      <dl className="detail-list mb-5">
        <div className="detail-row"><dt>Acción</dt><dd>{titleCase(audit.accion)}</dd></div>
        <div className="detail-row"><dt>Actor</dt><dd>{audit.usuario_id ?? 'Sistema o cuenta eliminada'}</dd></div>
      </dl>
      {fields.length ? (
        <div className="space-y-3" aria-label="Campos modificados">
          {fields.map((field) => (
            <section key={field} className="rounded-lg border border-line p-3">
              <h3 className="text-sm font-semibold text-ink-900">{titleCase(field)}</h3>
              <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div><dt className="text-xs text-ink-500">Antes</dt><dd className="break-words text-sm text-ink-800">{textValue(before[field])}</dd></div>
                <div><dt className="text-xs text-ink-500">Después</dt><dd className="break-words text-sm text-ink-800">{textValue(after[field])}</dd></div>
              </dl>
            </section>
          ))}
        </div>
      ) : <p className="text-sm text-ink-600">No hay valores de campos disponibles para este cambio.</p>}
      <p className="mt-4 text-xs text-ink-500">Los datos sensibles se muestran redactados.</p>
    </AdminDrawer>
  )
}
