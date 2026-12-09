import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  getAdminApplication,
  getAdminApplications,
  reviewAdminApplication,
  resendAdminApplicationActivation,
  stepUpAdminAuthorization,
  getLocalEmailRoute,
  getLocalProfessionalApplicationNotice,
  type AdminApplicationDetail,
  type AdminApplicationListItem,
  type AdminApplicationReviewInput,
  type AdminApplicationsPage,
  type AdminApplicationState,
} from '@/api/public'
import { ApiRequestError } from '@/api/public'
import { formatDate } from '@/portal/admin/lib/format'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { AdminApplicationReviewDialog } from './AdminApplicationReviewDialog'

const pageSize = 10
const statuses = ['Todos', 'PENDIENTE', 'EN_REVISION', 'APROBADA', 'RECHAZADA']

function messageFor(error: unknown): string {
  if (error instanceof ApiRequestError && error.code === 'ADMIN_STEP_UP_INVALID') {
    return 'El código no es válido o ya venció. Revisa tu aplicación MFA e intenta de nuevo.'
  }
  return error instanceof Error ? error.message : 'No pudimos completar la solicitud. Intenta nuevamente.'
}

export function AdminApplicationsPanel() {
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [status, setStatus] = useState('Todos')
  const [page, setPage] = useState(1)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [result, setResult] = useState<AdminApplicationsPage | null>(null)
  const [loadedQueryKey, setLoadedQueryKey] = useState('')
  const [loadError, setLoadError] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedId = searchParams.get('postulacion')
  const [selectedFromTable, setSelectedFromTable] = useState('')
  const selectedId = linkedId ?? selectedFromTable
  const [detailAttempt, setDetailAttempt] = useState(0)
  const detailKey = selectedId ? `${selectedId}:${detailAttempt}` : null
  const [detail, setDetail] = useState<{
    key: string
    application: AdminApplicationDetail | null
    error: string
  } | null>(null)
  const currentDetail = detail?.key === detailKey ? detail : null
  const selectedApplication = currentDetail?.application ?? null
  const detailError = currentDetail?.error ?? ''
  const detailLoading = Boolean(selectedId && !currentDetail)
  const [saving, setSaving] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [localActivationEmail, setLocalActivationEmail] = useState('')
  const [localNoticeEmail, setLocalNoticeEmail] = useState('')
  const [localNotice, setLocalNotice] = useState<{ asunto: string; mensaje: string } | null>(null)
  const [localMailError, setLocalMailError] = useState('')
  const queryKey = JSON.stringify([page, deferredSearch, status, reloadNonce])
  const loading = loadedQueryKey !== queryKey

  useEffect(() => {
    let current = true
    void getAdminApplications({
      page,
      pageSize,
      q: deferredSearch,
      state: status === 'Todos' ? undefined : status as AdminApplicationState,
    }).then((response) => {
      if (!current) return
      setResult(response)
      setLoadError('')
      setLoadedQueryKey(queryKey)
    }).catch((error: unknown) => {
      if (!current) return
      setLoadError(messageFor(error))
      setLoadedQueryKey(queryKey)
    })
    return () => { current = false }
  }, [page, deferredSearch, status, reloadNonce, queryKey])

  useEffect(() => {
    if (!detailKey) return
    let current = true
    void getAdminApplication(selectedId)
      .then((application) => {
        if (current) setDetail({ key: detailKey, application, error: '' })
      })
      .catch((error: unknown) => {
        if (current) setDetail({ key: detailKey, application: null, error: messageFor(error) })
      })
    return () => { current = false }
  }, [detailKey, selectedId])

  const clearLink = () => {
    if (!linkedId) return
    const next = new URLSearchParams(searchParams)
    next.delete('postulacion')
    setSearchParams(next, { replace: true })
  }

  const openApplication = (applicationId: string) => {
    clearLink()
    setSelectedFromTable(applicationId)
    setReviewError('')
    setDetailAttempt((attempt) => attempt + 1)
  }

  const clearSelection = () => {
    clearLink()
    setSelectedFromTable('')
    setDetailAttempt((attempt) => attempt + 1)
  }

  const closeApplication = () => {
    if (saving) return
    clearSelection()
    setReviewError('')
  }

  const submitReview = async (input: AdminApplicationReviewInput, totpCode: string) => {
    if (!selectedApplication || saving) return
    setSaving(true)
    setReviewError('')
    try {
      await stepUpAdminAuthorization(totpCode)
      const response = await reviewAdminApplication(selectedApplication.id, input)
      setLocalActivationEmail(response.activation_delivery === 'LOCAL_SINK' ? selectedApplication.correo : '')
      setLocalNoticeEmail(response.decision_notice_delivery === 'LOCAL_SINK' ? selectedApplication.correo : '')
      setLocalNotice(null)
      setLocalMailError('')
      clearSelection()
      setSuccessMessage(response.activation_delivery === 'LOCAL_SINK'
        ? 'Aprobación registrada. El enlace quedó en el buzón local de este equipo; no se envió correo externo.'
        : response.activation_delivery === 'SMTP_REQUESTED'
          ? 'Aprobación registrada. Se solicitó al proveedor configurado enviar el enlace de activación.'
          : response.decision_notice_delivery === 'LOCAL_SINK'
            ? 'Rechazo registrado. El motivo quedó en un aviso del buzón local de este equipo.'
            : response.decision_notice_delivery === 'SMTP_REQUESTED'
              ? 'Rechazo registrado. Se solicitó al proveedor configurado enviar el motivo.'
              : response.decision_notice_delivery === 'NOT_AVAILABLE'
                ? 'Rechazo registrado. No se pudo preparar el aviso; el motivo permanece en el expediente.'
                : `Revisión registrada: ${response.estado.toLocaleLowerCase('es').replace('_', ' ')}.`)
      setReloadNonce((value) => value + 1)
    } catch (error) {
      setReviewError(messageFor(error))
    } finally {
      setSaving(false)
    }
  }

  const openLocalActivation = async () => {
    if (!localActivationEmail) return
    setLocalMailError('')
    try {
      const { ruta } = await getLocalEmailRoute(localActivationEmail, 'activacion-colaborador')
      window.location.assign(ruta)
    } catch (error) {
      setLocalMailError(messageFor(error))
    }
  }

  const resendActivation = async (applicationId: string, totpCode: string) => {
    if (!selectedApplication || saving) return
    setSaving(true)
    setReviewError('')
    try {
      await stepUpAdminAuthorization(totpCode)
      const response = await resendAdminApplicationActivation(applicationId)
      setLocalActivationEmail(response.activation_delivery === 'LOCAL_SINK' ? selectedApplication.correo : '')
      setLocalNoticeEmail('')
      setLocalNotice(null)
      setLocalMailError('')
      setSuccessMessage(response.activation_delivery === 'LOCAL_SINK'
        ? 'Nuevo enlace preparado en el buzón local. El enlace anterior quedó invalidado.'
        : 'Se solicitó un nuevo enlace al canal de correo configurado; el anterior quedó invalidado.')
      clearSelection()
      setReloadNonce((value) => value + 1)
    } catch (error) {
      setReviewError(messageFor(error))
    } finally {
      setSaving(false)
    }
  }

  const readLocalNotice = async () => {
    if (!localNoticeEmail) return
    setLocalMailError('')
    try {
      setLocalNotice(await getLocalProfessionalApplicationNotice(localNoticeEmail))
    } catch (error) {
      setLocalMailError(messageFor(error))
    }
  }

  const columns = useMemo<AdminTableColumn<AdminApplicationListItem>[]>(() => [
    { id: 'applicant', header: 'Postulante', cell: (row) => <div><strong>{row.nombres} {row.apellidos}</strong><small>{row.area_especializacion}</small></div> },
    { id: 'email', header: 'Correo', cell: (row) => row.correo },
    { id: 'documents', header: 'Documentos', cell: (row) => <span>{row.tiene_cv ? 'CV' : 'Sin CV'} · {row.tiene_credencial ? 'Credencial' : 'Sin credencial'}</span> },
    { id: 'state', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.estado} /> },
    { id: 'created', header: 'Postulación', cell: (row) => formatDate(row.created_at) },
  ], [])

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2>Solicitudes profesionales</h2><p className="text-sm text-ink-600">La revisión de licencias y credenciales es manual.</p></div>
      <AdminButton size="sm" variant="ghost" onClick={() => setReloadNonce((value) => value + 1)}>Actualizar</AdminButton>
    </div>
    <AdminFilterBar
      search={search}
      onSearch={(value) => { setSearch(value); setPage(1); setSuccessMessage('') }}
      searchLabel="Buscar postulaciones"
      searchPlaceholder="Buscar por nombre, correo o área"
    >
      <AdminSelectFilter label="Estado" value={status} options={statuses} onChange={(value) => { setStatus(value); setPage(1) }} />
    </AdminFilterBar>
    {successMessage ? <div className="mb-3 space-y-2" role="status">
      <p>{successMessage}</p>
      {localActivationEmail ? <AdminButton size="sm" onClick={() => { void openLocalActivation() }}>Abrir enlace de activación local</AdminButton> : null}
      {localNoticeEmail ? <AdminButton size="sm" onClick={() => { void readLocalNotice() }}>Ver aviso del buzón local</AdminButton> : null}
      {localMailError ? <p role="alert">{localMailError}</p> : null}
    </div> : null}
    {loading ? <p role="status">Cargando postulaciones…</p> : loadError ? <div role="alert"><p>{loadError}</p><AdminButton onClick={() => setReloadNonce((value) => value + 1)}>Reintentar</AdminButton></div> : <AdminDataTable
      rows={result?.items ?? []}
      columns={columns}
      pageSize={pageSize}
      rowKey={(row) => row.id}
      caption="Solicitudes profesionales"
      itemLabel="postulaciones en esta página"
      emptyTitle="No hay postulaciones para mostrar"
      emptyDescription="Prueba otros filtros o vuelve a consultar más tarde."
      renderActions={(row) => <AdminButton size="sm" onClick={() => { openApplication(row.id) }}>Revisar</AdminButton>}
    />}
    {!loading && !loadError && result && result.total_pages > 1 ? <div className="mt-4 flex items-center justify-between">
      <span>Página {result.page} de {result.total_pages} · {result.total} resultados</span>
      <div className="flex gap-2">
        <AdminButton disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</AdminButton>
        <AdminButton disabled={page >= result.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</AdminButton>
      </div>
    </div> : null}
    <AdminDialog
      open={Boolean(selectedId && (detailLoading || detailError))}
      title="Revisión de postulación"
      description="Cargando el expediente desde el backend."
      onClose={closeApplication}
    >
      {detailLoading ? <p role="status">Cargando expediente…</p> : <div role="alert"><p>{detailError}</p><AdminButton onClick={() => {
        if (selectedId) openApplication(selectedId)
      }}>Reintentar</AdminButton></div>}
    </AdminDialog>
    <AdminApplicationReviewDialog
      key={selectedId || 'closed'}
      application={selectedApplication}
      onClose={closeApplication}
      onReview={submitReview}
      onResendActivation={resendActivation}
      saving={saving}
      error={reviewError}
    />
    <AdminDialog
      open={Boolean(localNotice)}
      title={localNotice?.asunto ?? 'Aviso local'}
      description="Vista del buzón local de desarrollo. Este aviso no se envió por correo externo."
      onClose={() => setLocalNotice(null)}
    >
      {localNotice ? <p className="whitespace-pre-wrap">{localNotice.mensaje}</p> : null}
    </AdminDialog>
  </>
}
