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

import type { EmailTemplateRecord } from '@/portal/admin/types'
import { AdminCommunicationsPanel } from './AdminCommunicationsPanel'

type ContentTab = 'communications' | 'templates'
const contentTabs: ContentTab[] = ['communications', 'templates']
const tabIsValid = (value: string | null): value is ContentTab => value !== null && contentTabs.includes(value as ContentTab)

export function AdminContentScreen() {
  const { data } = useAdminData()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const [tab, setTab] = useState<ContentTab>(tabIsValid(requestedTab) ? requestedTab : 'communications')
  useEffect(() => { if (tabIsValid(requestedTab) && requestedTab !== tab) setTab(requestedTab) }, [requestedTab, tab])
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [status, setStatus] = useState('Todos')
  const [templateType, setTemplateType] = useState('Todos')
  const [viewingTemplate, setViewingTemplate] = useState<EmailTemplateRecord | null>(null)

  const reset = () => {
    setSearch('')
    setStatus('Todos')
    setTemplateType('Todos')
  }
  const selectTab = (value: ContentTab) => {
    setTab(value)
    setSearchParams({ tab: value }, { replace: true })
    reset()
  }
  const templates = useMemo(() => data.emailTemplates.filter((row) =>
    matchesQuery(row, deferredSearch, ['name', 'event', 'subject'])
      && (status === 'Todos' || row.status === status)
      && (templateType === 'Todos' || row.type === templateType),
  ), [data.emailTemplates, deferredSearch, status, templateType])

  const templateColumns: AdminTableColumn<EmailTemplateRecord>[] = [
    { id: 'name', header: 'Nombre', sortValue: (row) => row.name, cell: (row) => <strong className="font-semibold text-ink-900">{row.name}</strong> },
    { id: 'type', header: 'Tipo', cell: (row) => etiqueta(row.type) },
    { id: 'channel', header: 'Canal', cell: (row) => etiqueta(row.channel) },
    { id: 'event', header: 'Evento asociado', cell: (row) => etiqueta(row.event) },
    { id: 'updated', header: 'Última actualización', sortValue: (row) => row.updated, cell: (row) => formatDate(row.updated) },
    { id: 'status', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.status} /> },
  ]
  const filtrosActivos = Boolean(search.trim()) || status !== 'Todos' || templateType !== 'Todos'
  const conteoPorEstado = data.emailTemplates.reduce<Record<string, number>>((acc, row) => {
    acc[row.status] = (acc[row.status] ?? 0) + 1
    return acc
  }, { Todos: data.emailTemplates.length })
  const exportRows = templates.map((row) => [row.name, row.type, row.channel, row.event, row.updated, row.status])

  return <>
    <AdminPageHeader
      title="Alertas y contenido"
      description="Comunicaciones y plantillas de correo que SAFE envía a empresas y profesionales."
    />
    <AdminCard className="mt-5">
      <AdminTabs ariaLabel="Contenido" value={tab} onChange={selectTab} items={[
        { value: 'communications', label: 'Comunicaciones' },
        { value: 'templates', label: 'Plantillas', count: data.emailTemplates.length },
      ]}>
        {tab === 'communications' ? <AdminCommunicationsPanel /> : <>
          <p role="note" className="admin-readonly m-4" title="Las plantillas de correo viven en el código del backend; aquí se consultan como referencia.">
            <Lock aria-hidden="true" size={14} />Plantillas de referencia · solo lectura
          </p>
          <div className="admin-pill-row">
            <AdminPillFilter label="Filtrar por estado" value={status} options={['Todos', ...new Set(data.emailTemplates.map((row) => row.status))]} counts={conteoPorEstado} onChange={setStatus} />
          </div>
          <AdminFilterBar search={search} onSearch={setSearch} searchPlaceholder="Buscar plantilla"
            actions={<>
              <AdminButton size="sm" variant="ghost" onClick={reset}><RefreshCcw aria-hidden="true" size={15} />Limpiar filtros</AdminButton>
              <AdminButton size="sm" onClick={() => downloadExcel('Plantillas', ['Nombre', 'Tipo', 'Canal', 'Evento asociado', 'Última actualización', 'Estado'], exportRows, 'safe-templates')}>
                <Download aria-hidden="true" size={15} />Exportar Excel
              </AdminButton>
            </>}>
            <AdminSelectFilter label="Tipo" value={templateType} options={['Todos', ...uniqueValues(data.emailTemplates, 'type')]} onChange={setTemplateType} />
          </AdminFilterBar>
          <AdminDataTable rows={templates} columns={templateColumns} rowKey={(row) => row.id}
            caption="Plantillas de correo de referencia" filtered={filtrosActivos} pageSize={7} itemLabel="plantillas" actionsLabel="Ver plantilla"
            renderActions={(row) => <AdminButton size="icon" variant="ghost" onClick={() => setViewingTemplate(row)} aria-label={`Ver ${row.name}`}>
              <Eye aria-hidden="true" size={16} />
            </AdminButton>} />
        </>}
      </AdminTabs>
    </AdminCard>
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
