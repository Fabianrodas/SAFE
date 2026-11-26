import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Download, Edit3, Eye, EyeOff, Library, Plus, RefreshCcw, Trash2, UsersRound, Video } from 'lucide-react'
import {
  ApiRequestError,
  createAdminTutorial,
  deleteAdminTutorial,
  getAdminTutorialCatalog,
  stepUpAdminAuthorization,
  updateAdminTutorial,
  type AdminTutorialCatalog,
  type AdminTutorialDto,
  type AdminTutorialWrite,
} from '@/api/public'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminKpiCard } from '@/portal/admin/components/ui/AdminKpiCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { matchesQuery, uniqueValues } from '@/portal/admin/lib/filtering'
import { formatDuration } from '@/portal/admin/lib/format'
import { etiqueta } from '@/portal/admin/lib/etiquetas'
import { AdminTutorialDialog } from './AdminTutorialDialog'

type QuickAction = { type: 'delete' | 'state'; tutorial: AdminTutorialDto }

function messageFor(error: unknown): string {
  if (error instanceof ApiRequestError && error.code === 'ADMIN_STEP_UP_INVALID') {
    return 'El código no es válido o ya venció. Revisa tu aplicación de autenticación e intenta de nuevo.'
  }
  return error instanceof Error ? error.message : 'No pudimos completar la operación. Intenta nuevamente.'
}

function tutorialWrite(tutorial: AdminTutorialDto, modules: AdminTutorialCatalog['modules']): AdminTutorialWrite {
  return {
    modulo: tutorial.modulo ?? modules[0]?.codigo ?? '',
    titulo: tutorial.titulo,
    descripcion: tutorial.descripcion,
    categoria: tutorial.categoria,
    audiencia: tutorial.audiencia,
    url_video: tutorial.url_video,
    url_miniatura: tutorial.url_miniatura,
    duracion_segundos: tutorial.duracion_segundos,
    estado: tutorial.estado,
    orden_visualizacion: tutorial.orden_visualizacion,
  }
}

export function AdminTutorialsScreen() {
  const [catalog, setCatalog] = useState<AdminTutorialCatalog>({ modules: [], tutorials: [], audits: [] })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadNonce, setReloadNonce] = useState(0)
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [audience, setAudience] = useState('Todos')
  const [category, setCategory] = useState('Todos')
  const [status, setStatus] = useState('Todos')
  const [editing, setEditing] = useState<AdminTutorialDto | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [quickAction, setQuickAction] = useState<QuickAction | null>(null)
  const [totpCode, setTotpCode] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    void getAdminTutorialCatalog()
      .then((nextCatalog) => {
        if (!current) return
        setCatalog(nextCatalog)
        setLoadError('')
      })
      .catch((error: unknown) => {
        if (current) setLoadError(messageFor(error))
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => { current = false }
  }, [reloadNonce])

  const reloadCatalog = () => {
    setLoading(true)
    setLoadError('')
    setReloadNonce((value) => value + 1)
  }
  const openTutorial = (tutorial: AdminTutorialDto | null) => {
    setEditing(tutorial)
    setDialogOpen(true)
  }
  const closeTutorial = () => {
    setDialogOpen(false)
    setEditing(null)
  }
  const saveTutorial = async (input: AdminTutorialWrite, code: string) => {
    await stepUpAdminAuthorization(code)
    if (editing) await updateAdminTutorial(editing.id, input)
    else await createAdminTutorial(input)
    closeTutorial()
    reloadCatalog()
  }
  const openQuickAction = (action: QuickAction) => {
    setQuickAction(action)
    setTotpCode('')
    setActionError('')
  }
  const confirmQuickAction = async () => {
    if (!quickAction || busy) return
    if (!/^\d{6,8}$/.test(totpCode)) {
      setActionError('Ingresa un código de 6 a 8 dígitos.')
      return
    }
    setBusy(true)
    setActionError('')
    try {
      await stepUpAdminAuthorization(totpCode)
      if (quickAction.type === 'delete') {
        await deleteAdminTutorial(quickAction.tutorial.id)
      } else {
        const tutorial = quickAction.tutorial
        await updateAdminTutorial(tutorial.id, {
          ...tutorialWrite(tutorial, catalog.modules),
          estado: tutorial.estado === 'OCULTO' ? 'PUBLICADO' : 'OCULTO',
        })
      }
      setQuickAction(null)
      reloadCatalog()
    } catch (error) {
      setActionError(messageFor(error))
    } finally {
      setBusy(false)
    }
  }

  const rows = useMemo(
    () => catalog.tutorials.filter((item) => matchesQuery(item, deferredSearch, ['titulo', 'categoria', 'modulo', 'descripcion'])
      && (audience === 'Todos' || item.audiencia === audience)
      && (category === 'Todos' || item.categoria === category)
      && (status === 'Todos' || item.estado === status)),
    [audience, catalog.tutorials, category, deferredSearch, status],
  )
  const columns: AdminTableColumn<AdminTutorialDto>[] = [
    {
      id: 'thumbnail',
      header: 'Miniatura',
      cell: (row) => row.url_miniatura
        ? <img src={row.url_miniatura} alt="" className="h-10 w-16 rounded-md object-cover" />
        : <span className="grid h-10 w-16 place-items-center rounded-md bg-surface text-ink-500"><Video aria-hidden="true" size={17} /></span>,
    },
    { id: 'title', header: 'Título', sortValue: (row) => row.titulo, cell: (row) => <div><strong>{row.titulo}</strong><small>{row.descripcion}</small></div> },
    { id: 'module', header: 'Módulo', cell: (row) => row.modulo_nombre ?? 'Sin módulo' },
    { id: 'category', header: 'Categoría', cell: (row) => <div><span>{etiqueta(row.categoria)}</span><small>Para {etiqueta(row.audiencia).toLowerCase()}</small></div> },
    { id: 'duration', header: 'Duración', cell: (row) => row.duracion_segundos === null ? '—' : formatDuration(row.duracion_segundos) },
    { id: 'status', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.estado} /> },
  ]
  const exportRows = rows.map((row) => [
    row.titulo,
    row.descripcion,
    row.modulo_nombre ?? '',
    row.categoria,
    row.audiencia,
    row.duracion_segundos === null ? '—' : formatDuration(row.duracion_segundos),
    row.estado,
    row.updated_at,
  ])
  const categories = uniqueValues(catalog.tutorials, 'categoria')
  const audiences = uniqueValues(catalog.tutorials, 'audiencia')
  const states = uniqueValues(catalog.tutorials, 'estado')

  return <>
    <AdminPageHeader
      title="Video tutoriales"
      description="Administra los enlaces de contenido audiovisual disponibles para cada audiencia de SAFE."
      actions={<AdminButton variant="primary" onClick={() => openTutorial(null)} disabled={loading || Boolean(loadError) || catalog.modules.length === 0}>
        <Plus aria-hidden="true" size={16} />Subir tutorial
      </AdminButton>}
    />
    {loading ? <p role="status" className="mt-5 text-[13px] text-ink-700">Cargando biblioteca de tutoriales…</p> : null}
    {!loading && loadError ? <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p>{loadError}</p>
      <AdminButton onClick={reloadCatalog}><RefreshCcw aria-hidden="true" size={15} />Reintentar</AdminButton>
    </div> : null}
    {!loading && !loadError ? <>
      <div className="admin-kpi-grid mt-5">
        <AdminKpiCard item={{ title: 'Publicados', value: catalog.tutorials.filter((item) => item.estado === 'PUBLICADO').length, note: 'Visibles para su audiencia', icon: Video, ayuda: 'Tutoriales que las empresas o los profesionales ya pueden ver.' }} />
        <AdminKpiCard item={{ title: 'En la biblioteca', value: catalog.tutorials.length, note: 'Incluye borradores y ocultos', icon: Library, ayuda: 'Todos los tutoriales cargados, en cualquier estado.' }} />
        <AdminKpiCard item={{ title: 'Audiencias cubiertas', value: new Set(catalog.tutorials.map((item) => item.audiencia)).size, note: 'Empresa, Colaborador o Todos', icon: UsersRound, ayuda: 'Para cuántos públicos distintos hay al menos un tutorial.' }} />
      </div>
      <AdminCard className="mt-5">
        <div className="p-4"><h2 className="text-[15px] font-semibold text-ink-900">Biblioteca de tutoriales</h2><p className="mt-0.5 text-[13px] text-ink-700">Publica, oculta o actualiza los videos que se muestran en SAFE.</p></div>
        <AdminFilterBar search={search} onSearch={setSearch} searchPlaceholder="Título, categoría, módulo o descripción"
          actions={<AdminButton size="sm" onClick={() => downloadExcel('Tutoriales', ['Título', 'Descripción', 'Módulo', 'Categoría', 'Audiencia', 'Duración', 'Estado', 'Actualización'], exportRows, 'safe-tutoriales')}>
            <Download aria-hidden="true" size={15} />Exportar Excel
          </AdminButton>}>
          <AdminSelectFilter label="Audiencia" value={audience} options={['Todos', ...audiences]} onChange={setAudience} />
          <AdminSelectFilter label="Categoría" value={category} options={['Todos', ...categories]} onChange={setCategory} />
          <AdminSelectFilter label="Estado" value={status} options={['Todos', ...states]} onChange={setStatus} />
        </AdminFilterBar>
        <AdminDataTable rows={rows} columns={columns} rowKey={(row) => row.id}
          caption="Biblioteca de tutoriales: miniatura, título, módulo, categoría, duración, estado y acciones"
          pageSize={7}
          filtered={Boolean(search.trim()) || audience !== 'Todos' || category !== 'Todos' || status !== 'Todos'}
          emptyTitle={search.trim() || audience !== 'Todos' || category !== 'Todos' || status !== 'Todos' ? undefined : 'Aún no hay tutoriales'}
          emptyDescription={search.trim() || audience !== 'Todos' || category !== 'Todos' || status !== 'Todos' ? undefined : 'Sube el primero para que aparezca en la sección Video tutoriales de empresas y profesionales.'}
          emptyAction={search.trim() || audience !== 'Todos' || category !== 'Todos' || status !== 'Todos' || catalog.modules.length === 0 ? undefined : <AdminButton variant="primary" onClick={() => openTutorial(null)}><Plus aria-hidden="true" size={16} />Subir tutorial</AdminButton>}
          actionsLabel="Acciones" renderActions={(row) => <>
            <AdminButton size="icon" variant="ghost" onClick={() => openTutorial(row)} aria-label={`Editar tutorial ${row.titulo}`}>
              <Edit3 aria-hidden="true" size={16} />
            </AdminButton>
            {row.estado !== 'BORRADOR' ? <AdminButton size="icon" variant="ghost" onClick={() => openQuickAction({ type: 'state', tutorial: row })}
              aria-label={row.estado === 'OCULTO' ? `Publicar tutorial ${row.titulo}` : `Ocultar tutorial ${row.titulo}`}>
              {row.estado === 'OCULTO' ? <Eye aria-hidden="true" size={16} /> : <EyeOff aria-hidden="true" size={16} />}
            </AdminButton> : null}
            <AdminButton size="icon" variant="ghost" onClick={() => openQuickAction({ type: 'delete', tutorial: row })}
              aria-label={`Eliminar tutorial ${row.titulo}`}>
              <Trash2 aria-hidden="true" size={16} />
            </AdminButton>
          </>} />
      </AdminCard>
    </> : null}
    <AdminTutorialDialog tutorial={editing} modules={catalog.modules} open={dialogOpen} onClose={closeTutorial} onSave={saveTutorial} />
    <AdminDialog
      open={Boolean(quickAction)}
      title={quickAction?.type === 'delete' ? 'Confirmar eliminación' : quickAction?.tutorial.estado === 'OCULTO' ? 'Publicar tutorial' : 'Ocultar tutorial'}
      description={quickAction?.type === 'delete' ? 'Esta acción elimina el tutorial y queda registrada en auditoría.' : 'Confirma el cambio con tu código de autenticación.'}
      onClose={() => { if (!busy) setQuickAction(null) }}
      footer={<>
        <AdminButton onClick={() => setQuickAction(null)} disabled={busy}>Cancelar</AdminButton>
        <AdminButton variant={quickAction?.type === 'delete' ? 'danger' : 'primary'} onClick={() => void confirmQuickAction()} disabled={busy}>
          {busy ? 'Guardando…' : quickAction?.type === 'delete' ? 'Eliminar tutorial' : 'Confirmar'}
        </AdminButton>
      </>}
    >
      <p className="mb-4">{quickAction?.type === 'delete'
        ? <>¿Deseas eliminar <strong>{quickAction.tutorial.titulo}</strong>?</>
        : <>{quickAction?.tutorial.estado === 'OCULTO' ? 'Se volverá visible para su audiencia.' : 'Dejará de aparecer en las bibliotecas públicas.'}</>}</p>
      <div className="form-field">
        <label htmlFor="tutorial-action-totp">Código de autenticación</label>
        <input id="tutorial-action-totp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}"
          maxLength={8} value={totpCode} onChange={(event) => setTotpCode(event.target.value)} />
      </div>
      {actionError ? <p role="alert" className="mt-4">{actionError}</p> : null}
    </AdminDialog>
  </>
}
