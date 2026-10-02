import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  getAdminApplication,
  getAdminApplications,
  reviewAdminApplication,
  stepUpAdminAuthorization,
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
  const [selectedId, setSelectedId] = useState('')
  const [selectedApplication, setSelectedApplication] = useState<AdminApplicationDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [saving, setSaving] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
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

  const openApplication = async (application: AdminApplicationListItem) => {
    setSelectedId(application.id)
    setSelectedApplication(null)
    setDetailLoading(true)
    setDetailError('')
    setReviewError('')
    try {
      const detail = await getAdminApplication(application.id)
      setSelectedApplication(detail)
    } catch (error) {
      setDetailError(messageFor(error))
    } finally {
      setDetailLoading(false)
    }
  }

  const closeApplication = () => {
    if (saving) return
    setSelectedId('')
    setSelectedApplication(null)
    setDetailError('')
    setReviewError('')
  }

  const submitReview = async (input: AdminApplicationReviewInput, totpCode: string) => {
    if (!selectedApplication || saving) return
    setSaving(true)
    setReviewError('')
    try {
      await stepUpAdminAuthorization(totpCode)
      const response = await reviewAdminApplication(selectedApplication.id, input)
      setSelectedId('')
      setSelectedApplication(null)
      setSuccessMessage(response.activation_email_sent
        ? 'Revisión registrada. El enlace de activación se envió al correo de la persona.'
        : `Revisión registrada: ${response.estado.toLocaleLowerCase('es').replace('_', ' ')}.`)
      setReloadNonce((value) => value + 1)
    } catch (error) {
      setReviewError(messageFor(error))
    } finally {
      setSaving(false)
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
    {successMessage ? <p className="mb-3" role="status">{successMessage}</p> : null}
    {loading ? <p role="status">Cargando postulaciones…</p> : loadError ? <div role="alert"><p>{loadError}</p><AdminButton onClick={() => setReloadNonce((value) => value + 1)}>Reintentar</AdminButton></div> : <AdminDataTable
      rows={result?.items ?? []}
      columns={columns}
      pageSize={pageSize}
      rowKey={(row) => row.id}
      caption="Solicitudes profesionales"
      itemLabel="postulaciones en esta página"
      emptyTitle="No hay postulaciones para mostrar"
      emptyDescription="Prueba otros filtros o vuelve a consultar más tarde."
      renderActions={(row) => <AdminButton size="sm" onClick={() => { void openApplication(row) }}>Revisar</AdminButton>}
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
        const item = result?.items.find((row) => row.id === selectedId)
        if (item) void openApplication(item)
      }}>Reintentar</AdminButton></div>}
    </AdminDialog>
    <AdminApplicationReviewDialog
      key={selectedId || 'closed'}
      application={selectedApplication}
      onClose={closeApplication}
      onReview={submitReview}
      saving={saving}
      error={reviewError}
    />
  </>
}
