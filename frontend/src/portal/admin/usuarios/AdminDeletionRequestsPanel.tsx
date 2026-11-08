import { useDeferredValue, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ApiRequestError,
  getAdminDeletionRequests,
  resolveAdminDeletionRequest,
  stepUpAdminAuthorization,
  type AccountDeletionRequestState,
  type AdminDeletionDecision,
  type AdminDeletionRequest,
  type AdminDeletionRequestsPage,
} from '@/api/public'
import { formatDate } from '@/portal/admin/lib/format'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'

const pageSize = 10
const statuses = ['Todos', 'PENDIENTE', 'ATENDIDA', 'RECHAZADA', 'CANCELADA']
const NOTE_MAX = 500

type PendingResolution = { request: AdminDeletionRequest; decision: AdminDeletionDecision } | null

function messageFor(error: unknown): string {
  if (error instanceof ApiRequestError && error.code === 'ADMIN_STEP_UP_INVALID') {
    return 'El código no es válido o ya venció. Revisa tu aplicación MFA e intenta de nuevo.'
  }
  return error instanceof Error ? error.message : 'No pudimos completar la solicitud. Intenta nuevamente.'
}

export function AdminDeletionRequestsPanel() {
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [status, setStatus] = useState('PENDIENTE')
  const [page, setPage] = useState(1)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [result, setResult] = useState<AdminDeletionRequestsPage | null>(null)
  const [loadedQueryKey, setLoadedQueryKey] = useState('')
  const [loadError, setLoadError] = useState('')
  const [pending, setPending] = useState<PendingResolution>(null)
  const [note, setNote] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [saving, setSaving] = useState(false)
  const [resolveError, setResolveError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const queryKey = JSON.stringify([page, deferredSearch, status, reloadNonce])
  const loading = loadedQueryKey !== queryKey

  useEffect(() => {
    let current = true
    void getAdminDeletionRequests({
      page,
      pageSize,
      q: deferredSearch,
      state: status === 'Todos' ? undefined : status as AccountDeletionRequestState,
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

  const openResolution = (request: AdminDeletionRequest, decision: AdminDeletionDecision) => {
    setPending({ request, decision })
    setNote('')
    setTotpCode('')
    setResolveError('')
    setSuccessMessage('')
  }

  const closeResolution = () => {
    if (saving) return
    setPending(null)
    setResolveError('')
  }

  const noteValid = note.trim().length > 0 && note.trim().length <= NOTE_MAX
  const canSubmit = !saving && noteValid && /^\d{6,8}$/.test(totpCode)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!pending || !canSubmit) return
    setSaving(true)
    setResolveError('')
    try {
      await stepUpAdminAuthorization(totpCode)
      await resolveAdminDeletionRequest(pending.request.id, pending.decision, note.trim())
      setSuccessMessage(pending.decision === 'ATENDIDA'
        ? 'Solicitud atendida. La cuenta quedó inactiva y sus datos se conservan.'
        : 'Solicitud rechazada. La cuenta no cambió.')
      setPending(null)
      setReloadNonce((value) => value + 1)
    } catch (error) {
      setResolveError(messageFor(error))
    } finally {
      setSaving(false)
    }
  }

  const columns = useMemo<AdminTableColumn<AdminDeletionRequest>[]>(() => [
    { id: 'user', header: 'Titular', cell: (row) => <div><strong>{row.usuario.nombres} {row.usuario.apellidos}</strong><small>{row.usuario.correo}</small></div> },
    { id: 'role', header: 'Perfil', cell: (row) => row.usuario.rol === 'EMPRESA' ? 'Empresa' : 'Colaborador' },
    { id: 'reason', header: 'Motivo', cell: (row) => row.motivo || '—' },
    { id: 'state', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.estado} /> },
    { id: 'created', header: 'Solicitada', cell: (row) => formatDate(row.creado_en) },
    { id: 'note', header: 'Resolución', cell: (row) => row.nota_resolucion || '—' },
  ], [])

  const isAttend = pending?.decision === 'ATENDIDA'

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2>Solicitudes de eliminación</h2>
        <p className="text-sm text-ink-600">Revisión manual. Atender una solicitud inactiva la cuenta; ningún dato se borra.</p>
      </div>
      <AdminButton size="sm" variant="ghost" onClick={() => setReloadNonce((value) => value + 1)}>Actualizar</AdminButton>
    </div>
    <AdminFilterBar
      search={search}
      onSearch={(value) => { setSearch(value); setPage(1); setSuccessMessage('') }}
      searchLabel="Buscar solicitudes de eliminación"
      searchPlaceholder="Buscar por nombre o correo"
    >
      <AdminSelectFilter label="Estado" value={status} options={statuses} onChange={(value) => { setStatus(value); setPage(1) }} />
    </AdminFilterBar>
    {successMessage ? <p className="mb-3" role="status">{successMessage}</p> : null}
    {loading ? <p role="status">Cargando solicitudes…</p> : loadError ? <div role="alert"><p>{loadError}</p><AdminButton onClick={() => setReloadNonce((value) => value + 1)}>Reintentar</AdminButton></div> : <AdminDataTable
      rows={result?.items ?? []}
      columns={columns}
      pageSize={pageSize}
      rowKey={(row) => row.id}
      caption="Solicitudes de eliminación"
      itemLabel="solicitudes en esta página"
      emptyTitle="No hay solicitudes para mostrar"
      emptyDescription="Prueba otros filtros o vuelve a consultar más tarde."
      renderActions={(row) => row.estado === 'PENDIENTE' ? <>
        <AdminButton size="sm" variant="danger" onClick={() => openResolution(row, 'ATENDIDA')}>Atender</AdminButton>
        <AdminButton size="sm" onClick={() => openResolution(row, 'RECHAZADA')}>Rechazar</AdminButton>
      </> : null}
    />}
    {!loading && !loadError && result && result.total_pages > 1 ? <div className="mt-4 flex items-center justify-between">
      <span>Página {result.page} de {result.total_pages} · {result.total} resultados</span>
      <div className="flex gap-2">
        <AdminButton disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</AdminButton>
        <AdminButton disabled={page >= result.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</AdminButton>
      </div>
    </div> : null}
    <AdminDialog
      open={pending !== null}
      title={isAttend ? 'Atender solicitud de eliminación' : 'Rechazar solicitud de eliminación'}
      description={pending ? `${pending.request.usuario.nombres} ${pending.request.usuario.apellidos} · ${pending.request.usuario.correo}` : ''}
      onClose={closeResolution}
      footer={<>
        <AdminButton disabled={saving} onClick={closeResolution}>Cancelar</AdminButton>
        <AdminButton variant={isAttend ? 'danger' : 'primary'} disabled={!canSubmit} onClick={() => document.querySelector<HTMLFormElement>('#admin-deletion-resolve-form')?.requestSubmit()}>
          {saving ? 'Guardando…' : isAttend ? 'Atender e inactivar' : 'Rechazar solicitud'}
        </AdminButton>
      </>}
    >
      <form id="admin-deletion-resolve-form" onSubmit={(event) => { void submit(event) }}>
        <p role="note" className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          {isAttend
            ? 'La cuenta pasará a INACTIVO y se cerrarán sus sesiones. El historial se conserva hasta que una revisión legal defina su retención.'
            : 'La cuenta seguirá activa. El titular verá la nota de resolución.'}
        </p>
        <label className="form-field">
          <span>Nota de resolución</span>
          <textarea value={note} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
        </label>
        <label className="form-field"><span>Código de autenticación</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} value={totpCode} onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 8))} /></label>
        <p className="text-sm text-ink-600">Se requiere una nota y el código de tu aplicación MFA.</p>
        {resolveError ? <p role="alert">{resolveError}</p> : null}
      </form>
    </AdminDialog>
  </>
}
