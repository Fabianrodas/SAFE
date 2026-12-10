import { useId, useRef, useState, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import type {
  AdminApplicationDetail,
  AdminApplicationFile,
  AdminApplicationReviewInput,
} from '@/api/public'
import { formatDate, formatMoney } from '@/portal/admin/lib/format'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'

const days = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

function Row({ label, value }: { label: string; value: ReactNode }) {
  return <div className="detail-row"><dt>{label}</dt><dd>{value ?? '—'}</dd></div>
}

function PrivateAttachment({ file }: { file: AdminApplicationFile | undefined }) {
  if (!file || !file.descarga.startsWith('/api/v1/admin/applications/')) return <span>—</span>
  const label = file.tipo === 'CV' ? 'Descargar hoja de vida' : file.tipo === 'CREDENCIAL' ? 'Descargar credencial' : 'Descargar fotografía'
  return <a className="document-link min-h-11 inline-flex items-center gap-1" href={file.descarga} download rel="noreferrer">
    {label} · {file.nombre}<ExternalLink aria-hidden="true" size={13} />
  </a>
}

export function AdminApplicationReviewDialog({
  application,
  onClose,
  onReview,
  onResendActivation,
  saving,
  error,
}: {
  application: AdminApplicationDetail | null
  onClose: () => void
  onReview: (input: AdminApplicationReviewInput, totpCode: string) => Promise<void>
  onResendActivation: (applicationId: string, totpCode: string) => Promise<void>
  saving: boolean
  error: string
}) {
  const [reason, setReason] = useState('')
  const [evidence, setEvidence] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [formError, setFormError] = useState('')
  const reasonId = useId()
  const evidenceId = useId()
  const totpId = useId()
  const reasonRef = useRef<HTMLTextAreaElement>(null)
  const evidenceRef = useRef<HTMLTextAreaElement>(null)
  const totpRef = useRef<HTMLInputElement>(null)
  // El cuerpo del diálogo es largo y con scroll: lleva al campo que falta para que se vea qué corregir.
  const reject = (message: string, field: { current: HTMLElement | null }) => {
    setFormError(message)
    field.current?.focus()
    field.current?.scrollIntoView?.({ block: 'center' })
  }
  const pending = Boolean(application && ['PENDIENTE', 'EN_REVISION'].includes(application.estado))
  const fileByType = (kind: AdminApplicationFile['tipo']) => application?.archivos.find((file) => file.tipo === kind)

  const submit = async (estado: AdminApplicationReviewInput['estado']) => {
    if (!application || !pending || saving) return
    const trimmedReason = reason.trim()
    const trimmedEvidence = evidence.trim()
    if (estado === 'RECHAZADA' && !trimmedReason) {
      reject('Escribe un motivo de rechazo antes de continuar.', reasonRef)
      return
    }
    if (estado === 'APROBADA' && trimmedEvidence.length < 10) {
      reject('Registra una evidencia breve de la revisión manual antes de aprobar.', evidenceRef)
      return
    }
    if (!/^\d{6,8}$/.test(totpCode)) {
      reject('Ingresa el código MFA de seis a ocho dígitos.', totpRef)
      return
    }
    setFormError('')
    const input: AdminApplicationReviewInput = { estado }
    if (estado === 'RECHAZADA') input.motivo_rechazo = trimmedReason
    if (estado === 'APROBADA') input.evidencia_revision = trimmedEvidence
    await onReview(input, totpCode)
  }

  const resendActivation = async () => {
    if (!application || !application.activation_pending || saving) return
    if (!/^\d{6,8}$/.test(totpCode)) {
      reject('Ingresa el código MFA de seis a ocho dígitos.', totpRef)
      return
    }
    setFormError('')
    await onResendActivation(application.id, totpCode)
  }

  return <AdminDialog
    open={Boolean(application)}
    title={application ? `${application.nombres} ${application.apellidos}` : 'Solicitud profesional'}
    description="La validez de licencias y credenciales requiere revisión humana en la fuente correspondiente."
    onClose={onClose}
    wide
    footer={application && pending ? <>
      {formError || error ? <p role="alert" className="application-review__alert">{formError || error}</p> : null}
      {application.estado === 'PENDIENTE' ? <AdminButton disabled={saving} onClick={() => { void submit('EN_REVISION') }}>Marcar en revisión</AdminButton> : null}
      <AdminButton variant="danger" disabled={saving} onClick={() => { void submit('RECHAZADA') }}>Rechazar</AdminButton>
      <AdminButton variant="success" disabled={saving} onClick={() => { void submit('APROBADA') }}>{saving ? 'Guardando…' : 'Aprobar profesional'}</AdminButton>
    </> : application?.activation_pending ? <>
      {formError || error ? <p role="alert" className="application-review__alert">{formError || error}</p> : null}
      <AdminButton disabled={saving} onClick={() => { void resendActivation() }}>
        {saving ? 'Preparando…' : 'Reenviar enlace de activación'}
      </AdminButton>
      <AdminButton onClick={onClose}>Cerrar</AdminButton>
    </> : <AdminButton onClick={onClose}>Cerrar</AdminButton>}
  >
    {application ? <div className="application-review">
      <div className="application-review__summary">
        <div><span>Estado de solicitud</span><AdminStatusBadge status={application.estado} /></div>
        <div><span>Fecha de postulación</span><strong>{formatDate(application.created_at, true)}</strong></div>
        {application.reviewed_at ? <div><span>Fecha de revisión</span><strong>{formatDate(application.reviewed_at, true)}</strong></div> : null}
      </div>
      <section className="review-section"><h3>Información personal</h3><dl className="detail-list">
        <Row label="Nombres" value={application.nombres} />
        <Row label="Apellidos" value={application.apellidos} />
        <Row label="Correo" value={application.correo} />
        <Row label="Teléfono" value={application.telefono} />
        <Row label="País" value={application.pais} />
        <Row label="Ciudad" value={application.ciudad} />
      </dl></section>
      <section className="review-section"><h3>Información profesional</h3><dl className="detail-list">
        <Row label="Área" value={application.area_especializacion} />
        <Row label="Especialidad principal" value={application.especialidad_principal} />
        <Row label="Trabajo actual" value={application.trabajo_actual} />
        <Row label="Hoja de vida" value={<PrivateAttachment file={fileByType('CV')} />} />
        <Row label="Licencia" value={application.numero_licencia} />
        <Row label="Entidad emisora" value={application.entidad_emisora} />
        <Row label="Credencial" value={<PrivateAttachment file={fileByType('CREDENCIAL')} />} />
        <Row label="Fotografía" value={<PrivateAttachment file={fileByType('FOTO')} />} />
        <Row label="Cómo llegó a SAFE" value={application.como_llego_safe} />
      </dl><p>{application.descripcion_profesional || '—'}</p></section>
      <section className="review-section"><h3>Perfil y disponibilidad</h3><dl className="detail-list">
        <Row label="Modalidad" value={application.modalidad_atencion} />
        <Row label="Tarifa referencial" value={application.tarifa_referencial == null ? null : formatMoney(Number(application.tarifa_referencial))} />
        <Row label="Disponibilidad" value={`${application.dias_disponibles.map((day) => days[day]).filter(Boolean).join(', ') || '—'} · ${application.hora_inicio_referencial ?? '—'} – ${application.hora_fin_referencial ?? '—'}`} />
        <Row label="Código de invitación" value={application.codigo_invitacion} />
      </dl></section>
      <section className="review-section"><h3>Consentimientos</h3>
        <p>{application.acepta_validacion ? 'Validación de información aceptada.' : 'Validación de información pendiente.'}</p>
        <p>{application.acepta_terminos ? 'Términos aceptados.' : 'Términos pendientes.'}</p>
      </section>
      {application.evidencia_revision ? <section className="review-section"><h3>Evidencia de revisión registrada</h3><p>{application.evidencia_revision}</p></section> : null}
      {application.motivo_rechazo ? <section className="review-section"><h3>Motivo de rechazo</h3><p>{application.motivo_rechazo}</p></section> : null}
      {application.activation_pending ? <section className="review-section">
        <h3>Activación pendiente</h3>
        <p>La cuenta aprobada todavía no se activa. Si el enlace venció o no llegó, puedes generar uno nuevo; el anterior dejará de funcionar.</p>
      </section> : null}
      {application.activation_pending ? <div className="form-field">
        <label htmlFor={totpId}>Código de autenticación MFA</label>
        <input ref={totpRef} id={totpId} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} value={totpCode} onChange={(event) => { setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 8)); setFormError('') }} />
      </div> : null}
      {pending ? <>
        <div className="form-field">
          <label htmlFor={reasonId}>Motivo de rechazo</label>
          <textarea ref={reasonRef} id={reasonId} value={reason} maxLength={1000} onChange={(event) => { setReason(event.target.value); setFormError('') }} placeholder="Escribe una razón clara para comunicarla al profesional." />
        </div>
        <div className="form-field">
          <label htmlFor={evidenceId}>Evidencia de revisión manual para aprobar</label>
          <textarea ref={evidenceRef} id={evidenceId} value={evidence} maxLength={1000} onChange={(event) => { setEvidence(event.target.value); setFormError('') }} placeholder="Indica la fuente consultada y el resultado. No incluyas identificadores completos ni secretos." />
          <p className="text-sm text-ink-600">SAFE no valida automáticamente licencias, credenciales ni identidad. La nota se registra en la auditoría junto con tu usuario y la fecha.</p>
        </div>
        <div className="form-field">
          <label htmlFor={totpId}>Código de autenticación MFA</label>
          <input ref={totpRef} id={totpId} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} value={totpCode} onChange={(event) => { setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 8)); setFormError('') }} />
        </div>
      </> : null}
    </div> : null}
  </AdminDialog>
}
