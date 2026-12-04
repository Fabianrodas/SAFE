import { useState } from 'react'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import type { AdminNormativeRecord } from '@/api/public'

export type RuleWorkflowAction = 'request' | 'review' | 'publish'

type RuleWorkflowSubmission = {
  decision?: 'APROBAR' | 'DEVOLVER'
  formula_fecha_validada?: boolean
  formula_monto_validada?: boolean
  motivo: string
  totpCode?: string
}

export function AdminRuleWorkflowDialog({
  rule,
  action,
  onClose,
  onSubmit,
}: {
  rule: AdminNormativeRecord
  action: RuleWorkflowAction
  onClose: () => void
  onSubmit: (payload: RuleWorkflowSubmission) => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [dateReviewed, setDateReviewed] = useState(false)
  const [amountReviewed, setAmountReviewed] = useState(false)
  const [totpCode, setTotpCode] = useState('')
  const [serverError, setServerError] = useState('')
  const [saving, setSaving] = useState(false)
  const needsDateReview = action === 'review' && Boolean(rule.formula_fecha)
  const needsAmountReview = action === 'review' && Boolean(rule.formula_monto)
  const title = action === 'request'
    ? 'Enviar regla a revisión'
    : action === 'review' ? 'Revisar regla tributaria' : 'Publicar regla tributaria'

  const submit = async (decision?: 'APROBAR' | 'DEVOLVER') => {
    if (reason.trim().length < 10) {
      setServerError('Escribe un motivo de al menos 10 caracteres.')
      return
    }
    if (decision === 'APROBAR' && needsDateReview && !dateReviewed) {
      setServerError('Confirma por separado la revisión de la fórmula de fecha.')
      return
    }
    if (decision === 'APROBAR' && needsAmountReview && !amountReviewed) {
      setServerError('Confirma por separado la revisión de la fórmula de monto.')
      return
    }
    setSaving(true)
    setServerError('')
    try {
      await onSubmit({
        decision,
        formula_fecha_validada: dateReviewed,
        formula_monto_validada: amountReviewed,
        motivo: reason.trim(),
        totpCode,
      })
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'No pudimos completar el cambio.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminDialog
      open
      title={title}
      description={action === 'review'
        ? 'La revisión no ejecuta fórmulas. Comprueba por separado las fórmulas que correspondan y deja constancia de tu decisión.'
        : action === 'publish'
          ? 'Al publicar, la versión anterior terminará el día previo a esta vigencia. La publicación conserva la fuente y el motivo en el historial.'
          : 'El borrador no afecta a las obligaciones de las empresas hasta que se revise y publique.'}
      onClose={onClose}
      wide
      footer={(
        <>
          <AdminButton onClick={onClose} disabled={saving}>Cancelar</AdminButton>
          {action === 'review' ? (
            <>
              <AdminButton variant="danger" onClick={() => void submit('DEVOLVER')} disabled={saving}>
                Devolver a borrador
              </AdminButton>
              <AdminButton variant="primary" onClick={() => void submit('APROBAR')} disabled={saving}>
                Aprobar revisión
              </AdminButton>
            </>
          ) : (
            <AdminButton variant="primary" onClick={() => void submit()} disabled={saving}>
              {saving ? 'Guardando…' : action === 'request' ? 'Enviar a revisión' : 'Publicar regla'}
            </AdminButton>
          )}
        </>
      )}
    >
      <div className="grid grid-cols-1 gap-4">
        {needsDateReview ? (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={dateReviewed} onChange={(event) => setDateReviewed(event.target.checked)} />
            Confirmo que revisé la fórmula de fecha
          </label>
        ) : null}
        {needsAmountReview ? (
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={amountReviewed} onChange={(event) => setAmountReviewed(event.target.checked)} />
            Confirmo que revisé la fórmula de monto
          </label>
        ) : null}
        <div className="form-field">
          <label htmlFor="rule-workflow-reason">{action === 'request' ? 'Qué debe revisarse' : 'Motivo de la decisión'}</label>
          <textarea id="rule-workflow-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} />
        </div>
        <div className="form-field">
          <label htmlFor="rule-workflow-totp">Código de autenticación</label>
          <p>Ingresa un código vigente si la verificación de administración venció.</p>
          <input id="rule-workflow-totp" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={totpCode} onChange={(event) => setTotpCode(event.target.value)} />
        </div>
        {serverError ? <p role="alert">{serverError}</p> : null}
      </div>
    </AdminDialog>
  )
}
