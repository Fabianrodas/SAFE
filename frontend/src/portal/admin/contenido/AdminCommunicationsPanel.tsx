import { useCallback, useDeferredValue, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Archive, Eye, Pencil, Plus, RefreshCcw, Send } from 'lucide-react'
import {
  ApiRequestError,
  changeAdminCommunicationState,
  createAdminCommunication,
  getAdminCommunications,
  stepUpAdminAuthorization,
  updateAdminCommunication,
  type AdminCommunication,
  type AdminCommunicationWrite,
} from '@/api/public'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminPillFilter } from '@/portal/admin/components/data/AdminPillFilter'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { formatDate } from '@/portal/admin/lib/format'

const TIPOS: Record<AdminCommunicationWrite['tipo'], string> = {
  AVISO: 'Aviso',
  CAMBIO_NORMATIVO: 'Cambio normativo',
  NOTICIA: 'Noticia',
}
const AUDIENCIAS: Record<AdminCommunicationWrite['audiencia'], string> = {
  EMPRESAS: 'Empresas',
  PROFESIONALES: 'Profesionales',
  TODOS: 'Empresas y profesionales',
}
const ESTADOS: Record<AdminCommunication['estado'], string> = {
  BORRADOR: 'Borrador',
  PUBLICADA: 'Publicada',
  ARCHIVADA: 'Archivada',
}
const VACIO: AdminCommunicationWrite = { titulo: '', mensaje: '', tipo: 'AVISO', audiencia: 'TODOS' }

function mensajeDeError(error: unknown): string {
  if (error instanceof ApiRequestError && error.code === 'ADMIN_STEP_UP_INVALID') {
    return 'El código de autenticación no es válido o ya se usó. Ingresa uno nuevo.'
  }
  return error instanceof Error ? error.message : 'No pudimos completar la acción. Inténtalo de nuevo.'
}

type Editor = { modo: 'crear' } | { modo: 'editar'; comunicado: AdminCommunication }
type Transicion = { accion: 'publish' | 'archive'; comunicado: AdminCommunication }

function CodigoTotp({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return <div className="form-field">
    <label htmlFor={id}>Código de autenticación</label>
    <input id={id} required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8}
      value={value} onChange={(event) => onChange(event.target.value)} />
  </div>
}

/** Comunicaciones persistidas: se redactan como borrador, se publican a su audiencia y se archivan. */
export function AdminCommunicationsPanel() {
  const baseId = useId()
  const [rows, setRows] = useState<AdminCommunication[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [status, setStatus] = useState('Todos')
  const [type, setType] = useState('Todos')
  const [audience, setAudience] = useState('Todos')
  const [viewing, setViewing] = useState<AdminCommunication | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [form, setForm] = useState<AdminCommunicationWrite>(VACIO)
  const [transition, setTransition] = useState<Transicion | null>(null)
  const [totp, setTotp] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let current = true
    getAdminCommunications()
      .then((result) => { if (current) { setRows(result); setLoadError('') } })
      .catch((error: unknown) => { if (current) setLoadError(mensajeDeError(error)) })
    return () => { current = false }
  }, [reload])

  const filtered = useMemo(() => (rows ?? []).filter((row) => {
    const query = deferredSearch.trim().toLowerCase()
    return (!query || `${row.titulo} ${row.mensaje}`.toLowerCase().includes(query))
      && (status === 'Todos' || ESTADOS[row.estado] === status)
      && (type === 'Todos' || TIPOS[row.tipo] === type)
      && (audience === 'Todos' || AUDIENCIAS[row.audiencia] === audience)
  }), [audience, deferredSearch, rows, status, type])

  const counts = (rows ?? []).reduce<Record<string, number>>((acc, row) => {
    acc[ESTADOS[row.estado]] = (acc[ESTADOS[row.estado]] ?? 0) + 1
    return acc
  }, { Todos: rows?.length ?? 0 })

  const openEditor = (next: Editor) => {
    setEditor(next)
    setForm(next.modo === 'editar'
      ? { titulo: next.comunicado.titulo, mensaje: next.comunicado.mensaje, tipo: next.comunicado.tipo, audiencia: next.comunicado.audiencia }
      : VACIO)
    setTotp('')
    setActionError('')
  }
  const closeDialogs = () => {
    if (saving) return
    setEditor(null)
    setTransition(null)
    setActionError('')
  }

  const run = useCallback(async (action: () => Promise<AdminCommunication>, success: string) => {
    setSaving(true)
    setActionError('')
    try {
      await stepUpAdminAuthorization(totp)
      await action()
      setEditor(null)
      setTransition(null)
      setNotice(success)
      setReload((value) => value + 1)
    } catch (error) {
      setActionError(mensajeDeError(error))
    } finally {
      setSaving(false)
    }
  }, [totp])

  const saveDraft = (event: FormEvent) => {
    event.preventDefault()
    if (!editor) return
    void run(
      () => editor.modo === 'editar' ? updateAdminCommunication(editor.comunicado.id, form) : createAdminCommunication(form),
      'Borrador guardado. Publícalo cuando esté listo para enviarse.',
    )
  }
  const confirmTransition = (event: FormEvent) => {
    event.preventDefault()
    if (!transition) return
    void run(
      () => changeAdminCommunicationState(transition.comunicado.id, transition.accion),
      transition.accion === 'publish' ? 'Comunicación publicada y enviada a su audiencia.' : 'Comunicación archivada.',
    )
  }

  const columns: AdminTableColumn<AdminCommunication>[] = [
    { id: 'title', header: 'Comunicación', sortValue: (row) => row.titulo, cell: (row) => <div><strong>{row.titulo}</strong><small className="line-clamp-1">{row.mensaje}</small></div> },
    { id: 'type', header: 'Tipo', cell: (row) => TIPOS[row.tipo] },
    { id: 'audience', header: 'Audiencia', cell: (row) => AUDIENCIAS[row.audiencia] },
    { id: 'status', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.estado} /> },
    { id: 'published', header: 'Publicación', cell: (row) => row.published_at ? `${formatDate(row.published_at, true)} · ${row.destinatarios ?? 0} destinatarios` : '—' },
    { id: 'updated', header: 'Última edición', sortValue: (row) => row.updated_at, cell: (row) => formatDate(row.updated_at, true) },
  ]

  if (loadError && rows === null) {
    return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4 text-[13.5px]">
      <p>No pudimos cargar las comunicaciones. {loadError}</p>
      <AdminButton onClick={() => setReload((value) => value + 1)}>Reintentar</AdminButton>
    </div>
  }

  return <>
    <div className="admin-pill-row">
      <AdminPillFilter label="Filtrar por estado" value={status} options={['Todos', ...Object.values(ESTADOS)]} counts={counts} onChange={setStatus} />
    </div>
    <AdminFilterBar search={search} onSearch={setSearch} searchPlaceholder="Buscar comunicación"
      actions={<>
        <AdminButton size="sm" variant="ghost" onClick={() => { setSearch(''); setStatus('Todos'); setType('Todos'); setAudience('Todos') }}><RefreshCcw aria-hidden="true" size={15} />Limpiar filtros</AdminButton>
        <AdminButton size="sm" variant="primary" onClick={() => openEditor({ modo: 'crear' })}><Plus aria-hidden="true" size={15} />Nueva comunicación</AdminButton>
      </>}>
      <AdminSelectFilter label="Tipo" value={type} options={['Todos', ...Object.values(TIPOS)]} onChange={setType} />
      <AdminSelectFilter label="Audiencia" value={audience} options={['Todos', ...Object.values(AUDIENCIAS)]} onChange={setAudience} />
    </AdminFilterBar>
    {notice ? <p role="status" className="px-4 pb-2 text-[13px] text-ink-700">{notice}</p> : null}
    {rows === null
      ? <p role="status" className="p-4 text-[13px] text-ink-700">Cargando comunicaciones…</p>
      : <AdminDataTable rows={filtered} columns={columns} rowKey={(row) => row.id}
        caption="Comunicaciones administrativas" filtered={filtered.length !== rows.length} pageSize={7} itemLabel="comunicaciones" actionsLabel="Acciones"
        renderActions={(row) => <div className="flex gap-1">
          <AdminButton size="icon" variant="ghost" onClick={() => setViewing(row)} aria-label={`Ver ${row.titulo}`}><Eye aria-hidden="true" size={16} /></AdminButton>
          {row.estado === 'BORRADOR' ? <>
            <AdminButton size="icon" variant="ghost" onClick={() => openEditor({ modo: 'editar', comunicado: row })} aria-label={`Editar ${row.titulo}`}><Pencil aria-hidden="true" size={16} /></AdminButton>
            <AdminButton size="icon" variant="ghost" onClick={() => { setTransition({ accion: 'publish', comunicado: row }); setTotp(''); setActionError('') }} aria-label={`Publicar ${row.titulo}`}><Send aria-hidden="true" size={16} /></AdminButton>
          </> : null}
          {row.estado === 'PUBLICADA'
            ? <AdminButton size="icon" variant="ghost" onClick={() => { setTransition({ accion: 'archive', comunicado: row }); setTotp(''); setActionError('') }} aria-label={`Archivar ${row.titulo}`}><Archive aria-hidden="true" size={16} /></AdminButton>
            : null}
        </div>} />}

    <AdminDialog open={Boolean(viewing)} title={viewing?.titulo ?? 'Comunicación'} onClose={() => setViewing(null)} footer={<AdminButton onClick={() => setViewing(null)}>Cerrar</AdminButton>}>
      {viewing ? <>
        <dl className="detail-list">
          <div className="detail-row"><dt>Estado</dt><dd><AdminStatusBadge status={viewing.estado} /></dd></div>
          <div className="detail-row"><dt>Tipo</dt><dd>{TIPOS[viewing.tipo]}</dd></div>
          <div className="detail-row"><dt>Audiencia</dt><dd>{AUDIENCIAS[viewing.audiencia]}</dd></div>
          <div className="detail-row"><dt>Publicación</dt><dd>{viewing.published_at ? `${formatDate(viewing.published_at, true)} · ${viewing.destinatarios ?? 0} destinatarios` : 'Sin publicar'}</dd></div>
          <div className="detail-row"><dt>Última edición</dt><dd>{formatDate(viewing.updated_at, true)}</dd></div>
        </dl>
        <section className="drawer-section"><h3>Mensaje</h3><p className="whitespace-pre-line">{viewing.mensaje}</p></section>
      </> : null}
    </AdminDialog>

    <AdminDialog open={Boolean(editor)} title={editor?.modo === 'editar' ? 'Editar borrador' : 'Nueva comunicación'}
      description="Se guarda como borrador; nadie la recibe hasta que la publiques." onClose={closeDialogs} wide
      footer={<>
        <AdminButton onClick={closeDialogs} disabled={saving}>Cancelar</AdminButton>
        <AdminButton variant="primary" type="submit" form={`${baseId}-editor`} disabled={saving}>{saving ? 'Guardando…' : 'Guardar borrador'}</AdminButton>
      </>}>
      <form id={`${baseId}-editor`} onSubmit={saveDraft}>
        <fieldset disabled={saving} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="form-field md:col-span-2">
            <label htmlFor={`${baseId}-titulo`}>Título</label>
            <input id={`${baseId}-titulo`} required maxLength={180} value={form.titulo} onChange={(event) => setForm({ ...form, titulo: event.target.value })} />
          </div>
          <div className="form-field">
            <label htmlFor={`${baseId}-tipo`}>Tipo</label>
            <select id={`${baseId}-tipo`} value={form.tipo} onChange={(event) => setForm({ ...form, tipo: event.target.value as AdminCommunicationWrite['tipo'] })}>
              {Object.entries(TIPOS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={`${baseId}-audiencia`}>Audiencia</label>
            <select id={`${baseId}-audiencia`} value={form.audiencia} onChange={(event) => setForm({ ...form, audiencia: event.target.value as AdminCommunicationWrite['audiencia'] })}>
              {Object.entries(AUDIENCIAS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="form-field md:col-span-2">
            <label htmlFor={`${baseId}-mensaje`}>Mensaje</label>
            <textarea id={`${baseId}-mensaje`} required maxLength={2000} rows={5} value={form.mensaje} onChange={(event) => setForm({ ...form, mensaje: event.target.value })} />
            <small>{form.mensaje.length}/2000 · Llega completo a la bandeja de cada destinatario.</small>
          </div>
          <div className="md:col-span-2"><CodigoTotp id={`${baseId}-totp-editor`} value={totp} onChange={setTotp} /></div>
        </fieldset>
        {actionError ? <p role="alert" className="mt-4">{actionError}</p> : null}
      </form>
    </AdminDialog>

    <AdminDialog open={Boolean(transition)}
      title={transition?.accion === 'publish' ? `Publicar «${transition.comunicado.titulo}»` : `Archivar «${transition?.comunicado.titulo ?? ''}»`}
      description={transition?.accion === 'publish'
        ? `Se enviará ahora a ${transition ? AUDIENCIAS[transition.comunicado.audiencia].toLowerCase() : ''} por bandeja y, según sus preferencias, por correo. No se puede deshacer el envío.`
        : 'Deja de aparecer como vigente; quienes ya la recibieron la conservan en su historial.'}
      onClose={closeDialogs}
      footer={<>
        <AdminButton onClick={closeDialogs} disabled={saving}>Cancelar</AdminButton>
        <AdminButton variant="primary" type="submit" form={`${baseId}-transition`} disabled={saving}>
          {saving ? 'Procesando…' : transition?.accion === 'publish' ? 'Publicar y enviar' : 'Archivar'}
        </AdminButton>
      </>}>
      <form id={`${baseId}-transition`} onSubmit={confirmTransition}>
        <fieldset disabled={saving}><CodigoTotp id={`${baseId}-totp-transition`} value={totp} onChange={setTotp} /></fieldset>
        {actionError ? <p role="alert" className="mt-4">{actionError}</p> : null}
      </form>
    </AdminDialog>
  </>
}
