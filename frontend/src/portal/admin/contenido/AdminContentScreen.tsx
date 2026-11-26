import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Download, Eye, Lock, RefreshCcw } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useAdminData } from '@/portal/admin/data/AdminDataContext'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminPillFilter } from '@/portal/admin/components/data/AdminPillFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { AdminTabs } from '@/portal/admin/components/ui/AdminTabs'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { matchesQuery, uniqueValues } from '@/portal/admin/lib/filtering'
import { formatDate } from '@/portal/admin/lib/format'
import { etiqueta } from '@/portal/admin/lib/etiquetas'

/** "2026-08-15 09:00" → fecha es-EC; los textos como "Publicada" se dejan igual. */
function programacion(valor: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(valor) ? formatDate(valor.replace(' ', 'T'), true) : etiqueta(valor)
}
import type { CommunicationRecord, EmailTemplateRecord } from '@/portal/admin/types'

type ContentTab = 'communications' | 'templates'
const contentTabs: ContentTab[] = ['communications', 'templates']
const tabIsValid = (value: string | null): value is ContentTab => value !== null && contentTabs.includes(value as ContentTab)
const categories = [['Todos', 'Todos'], ['Avisos', 'AVISO'], ['Cambios normativos', 'CAMBIO_NORMATIVO'], ['Noticias', 'NOTICIA'], ['Tutoriales', 'TUTORIAL'], ['Banners', 'BANNER'], ['Correos masivos', 'CORREO_MASIVO']] as const

export function AdminContentScreen() {
  const { data } = useAdminData()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const [tab, setTab] = useState<ContentTab>(tabIsValid(requestedTab) ? requestedTab : 'communications')
  useEffect(() => { if (tabIsValid(requestedTab) && requestedTab !== tab) setTab(requestedTab) }, [requestedTab, tab])
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [status, setStatus] = useState('Todos')
  const [audience, setAudience] = useState('Todos')
  const [type, setType] = useState('Todos')
  const [templateType, setTemplateType] = useState('Todos')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [viewingCommunication, setViewingCommunication] = useState<CommunicationRecord | null>(null)
  const [viewingTemplate, setViewingTemplate] = useState<EmailTemplateRecord | null>(null)

  const reset = () => {
    setSearch('')
    setStatus('Todos')
    setAudience('Todos')
    setType('Todos')
    setTemplateType('Todos')
    setDateFrom('')
    setDateTo('')
  }
  const selectTab = (value: ContentTab) => {
    setTab(value)
    setSearchParams({ tab: value }, { replace: true })
    reset()
  }
  const communications = useMemo(() => data.communications.filter((row) => {
    const day = row.updated.slice(0, 10)
    return matchesQuery(row, deferredSearch, ['title', 'description', 'type'])
      && (status === 'Todos' || row.status === status)
      && (audience === 'Todos' || row.audience === audience)
      && (type === 'Todos' || row.type === type)
      && (!dateFrom || day >= dateFrom)
      && (!dateTo || day <= dateTo)
  }), [audience, data.communications, dateFrom, dateTo, deferredSearch, status, type])
  const templates = useMemo(() => data.emailTemplates.filter((row) =>
    matchesQuery(row, deferredSearch, ['name', 'event', 'subject'])
      && (status === 'Todos' || row.status === status)
      && (templateType === 'Todos' || row.type === templateType),
  ), [data.emailTemplates, deferredSearch, status, templateType])

  const typeLabel = (code: string) => categories.find(([, value]) => value === code)?.[0] ?? code
  const typeByLabel = (label: string) => categories.find(([value]) => value === label)?.[1] ?? 'Todos'
  const communicationColumns: AdminTableColumn<CommunicationRecord>[] = [
    { id: 'title', header: 'Comunicación', sortValue: (row) => row.title, cell: (row) => <div><strong>{row.title}</strong><small>{row.description}</small></div> },
    { id: 'type', header: 'Tipo', cell: (row) => typeLabel(row.type) },
    { id: 'audience', header: 'Audiencia', cell: (row) => etiqueta(row.audience) },
    { id: 'status', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.status} /> },
    { id: 'schedule', header: 'Programación', cell: (row) => programacion(row.schedule) },
    { id: 'updated', header: 'Última edición', sortValue: (row) => row.updated, cell: (row) => formatDate(row.updated, true) },
  ]
  const templateColumns: AdminTableColumn<EmailTemplateRecord>[] = [
    { id: 'name', header: 'Nombre', sortValue: (row) => row.name, cell: (row) => <strong className="font-semibold text-ink-900">{row.name}</strong> },
    { id: 'type', header: 'Tipo', cell: (row) => etiqueta(row.type) },
    { id: 'channel', header: 'Canal', cell: (row) => etiqueta(row.channel) },
    { id: 'event', header: 'Evento asociado', cell: (row) => etiqueta(row.event) },
    { id: 'updated', header: 'Última actualización', sortValue: (row) => row.updated, cell: (row) => formatDate(row.updated) },
    { id: 'status', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.status} /> },
  ]
  const filtrosActivos = Boolean(search.trim()) || status !== 'Todos' || audience !== 'Todos' || type !== 'Todos' || templateType !== 'Todos' || Boolean(dateFrom) || Boolean(dateTo)
  const fuenteEstados: { status: string }[] = tab === 'communications' ? data.communications : data.emailTemplates
  const conteoPorEstado = fuenteEstados.reduce<Record<string, number>>((acc, row) => {
    acc[row.status] = (acc[row.status] ?? 0) + 1
    return acc
  }, { Todos: fuenteEstados.length })
  const exportRows = tab === 'communications'
    ? communications.map((row) => [row.title, row.type, row.audience, row.status, row.schedule, row.updated])
    : templates.map((row) => [row.name, row.type, row.channel, row.event, row.updated, row.status])
  const exportHeaders = tab === 'communications'
    ? ['Título', 'Tipo', 'Audiencia', 'Estado', 'Programación', 'Actualización']
    : ['Nombre', 'Tipo', 'Canal', 'Evento asociado', 'Última actualización', 'Estado']

  return <>
    <AdminPageHeader
      title="Alertas y contenido"
      description="Comunicaciones y plantillas de correo que SAFE envía a empresas y profesionales."
      actions={<span role="note" className="admin-readonly" title="Son datos de muestra: no se guardan cambios ni se publican o envían comunicaciones."><Lock aria-hidden="true" size={14} />Solo lectura · datos de muestra</span>}
    />
    <AdminCard className="mt-5">
      <AdminTabs ariaLabel="Contenido" value={tab} onChange={selectTab} items={[
        { value: 'communications', label: 'Comunicaciones', count: data.communications.length },
        { value: 'templates', label: 'Plantillas', count: data.emailTemplates.length },
      ]}>
        <div className="admin-pill-row">
          <AdminPillFilter
            label="Filtrar por estado"
            value={status}
            options={['Todos', ...new Set(fuenteEstados.map((row) => row.status))]}
            counts={conteoPorEstado}
            onChange={setStatus}
          />
        </div>
        <AdminFilterBar search={search} onSearch={setSearch}
          searchPlaceholder={tab === 'communications' ? 'Buscar comunicación' : 'Buscar plantilla'}
          actions={<>
            <AdminButton size="sm" variant="ghost" onClick={reset}><RefreshCcw aria-hidden="true" size={15} />Limpiar filtros</AdminButton>
            <AdminButton size="sm" onClick={() => downloadExcel(tab === 'communications' ? 'Comunicaciones' : 'Plantillas', exportHeaders, exportRows, `safe-${tab}`)}>
              <Download aria-hidden="true" size={15} />Exportar Excel
            </AdminButton>
          </>}>
          {tab === 'communications' ? <>
            <AdminSelectFilter label="Tipo" value={typeLabel(type)} options={categories.map(([label]) => label)} onChange={(label) => setType(typeByLabel(label))} />
            <AdminSelectFilter label="Audiencia" value={audience} options={['Todos', ...uniqueValues(data.communications, 'audience')]} onChange={setAudience} />
            <label className="admin-select-control"><span>Desde</span><input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
            <label className="admin-select-control"><span>Hasta</span><input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
          </> : <>
            <AdminSelectFilter label="Tipo" value={templateType} options={['Todos', ...uniqueValues(data.emailTemplates, 'type')]} onChange={setTemplateType} />
          </>}
        </AdminFilterBar>
        {tab === 'communications'
          ? <AdminDataTable rows={communications} columns={communicationColumns} rowKey={(row) => row.id}
            caption="Comunicaciones administrativas de referencia" filtered={filtrosActivos} pageSize={7} itemLabel="comunicaciones" actionsLabel="Ver comunicación"
            renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setViewingCommunication(row)} aria-label={`Ver ${row.title}`}>
              <Eye aria-hidden="true" size={16} />
            </AdminButton>} />
          : <AdminDataTable rows={templates} columns={templateColumns} rowKey={(row) => row.id}
            caption="Plantillas de correo de referencia" filtered={filtrosActivos} pageSize={7} itemLabel="plantillas" actionsLabel="Ver plantilla"
            renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setViewingTemplate(row)} aria-label={`Ver ${row.name}`}>
              <Eye aria-hidden="true" size={16} />
            </AdminButton>} />}
      </AdminTabs>
    </AdminCard>
    <AdminDialog open={Boolean(viewingCommunication)} title={viewingCommunication?.title ?? 'Comunicación'} onClose={() => setViewingCommunication(null)} footer={<AdminButton onClick={() => setViewingCommunication(null)}>Cerrar</AdminButton>}>
      {viewingCommunication ? <>
        <dl className="detail-list">
          <div className="detail-row"><dt>Estado</dt><dd><AdminStatusBadge status={viewingCommunication.status} /></dd></div>
          <div className="detail-row"><dt>Tipo</dt><dd>{typeLabel(viewingCommunication.type)}</dd></div>
          <div className="detail-row"><dt>Audiencia</dt><dd>{etiqueta(viewingCommunication.audience)}</dd></div>
          <div className="detail-row"><dt>Programación</dt><dd>{programacion(viewingCommunication.schedule)}</dd></div>
          <div className="detail-row"><dt>Canales</dt><dd>{viewingCommunication.channels.map(etiqueta).join(', ')}</dd></div>
          <div className="detail-row"><dt>Última edición</dt><dd>{formatDate(viewingCommunication.updated, true)}</dd></div>
        </dl>
        <section className="drawer-section"><h3>Descripción</h3><p>{viewingCommunication.description}</p></section>
      </> : null}
    </AdminDialog>
    <AdminDialog open={Boolean(viewingTemplate)} title={viewingTemplate?.name ?? 'Plantilla de correo'} description={viewingTemplate ? etiqueta(viewingTemplate.event) : undefined} onClose={() => setViewingTemplate(null)} footer={<AdminButton onClick={() => setViewingTemplate(null)}>Cerrar</AdminButton>}>
      {viewingTemplate ? <>
        <dl className="detail-list">
          <div className="detail-row"><dt>Tipo</dt><dd>{etiqueta(viewingTemplate.type)}</dd></div>
          <div className="detail-row"><dt>Canal</dt><dd>{etiqueta(viewingTemplate.channel)}</dd></div>
          <div className="detail-row"><dt>Asunto</dt><dd>{viewingTemplate.subject}</dd></div>
          <div className="detail-row"><dt>Estado</dt><dd><AdminStatusBadge status={viewingTemplate.status} /></dd></div>
          <div className="detail-row"><dt>Evento</dt><dd>{etiqueta(viewingTemplate.event)}</dd></div>
          <div className="detail-row"><dt>Actualización</dt><dd>{formatDate(viewingTemplate.updated)}</dd></div>
        </dl>
        <section className="drawer-section"><h3>Cuerpo del mensaje</h3><p className="whitespace-pre-line">{viewingTemplate.body}</p></section>
      </> : null}
    </AdminDialog>
  </>
}
