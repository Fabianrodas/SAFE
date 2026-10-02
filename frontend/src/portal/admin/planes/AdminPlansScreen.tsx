import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Boxes, CalendarClock, Download, Edit3, Eye, Plus, RefreshCcw, ShieldCheck, Trash2, UsersRound } from 'lucide-react'
import {
  ApiRequestError,
  createAdminPlan,
  deleteAdminPlan,
  getAdminPlans,
  getAdminRolePermissions,
  stepUpAdminAuthorization,
  updateAdminPlan,
  type AdminPlanDto,
  type AdminPlanWrite,
  type AdminPlansCatalog,
  type AdminRolePermissions,
} from '@/api/public'
import { matchesQuery } from '@/portal/admin/lib/filtering'
import { formatDate, formatMoney, formatNumber } from '@/portal/admin/lib/format'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminKpiCard } from '@/portal/admin/components/ui/AdminKpiCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { AdminTabs } from '@/portal/admin/components/ui/AdminTabs'
import type { PlanRecord } from '@/portal/admin/types'
import { AdminPlanDialog } from './AdminPlanDialog'

type PlanTab = 'plans' | 'usage' | 'permissions'
type UsageRow = {
  id: string
  plan: string
  users: number
  subscriptions: number
  pendingPayments: number
  modules: number
  updated_at: string
}

const limitLabel = (code: string) => code.replace(/_/g, ' ').toLocaleLowerCase('es')
const limitValue = (value: number) => value >= 999 ? 'Ilimitado' : formatNumber(value)

function toPlanRecord(plan: AdminPlanDto): PlanRecord {
  return {
    ...plan,
    precio_mensual: Number(plan.precio_mensual),
    nivel_soporte: plan.nivel_soporte || 'GENERAL',
    descripcion: plan.descripcion || '',
  }
}

function toPlanWrite(plan: PlanRecord): AdminPlanWrite {
  return {
    codigo: plan.codigo,
    nombre: plan.nombre,
    descripcion: plan.descripcion,
    precio_mensual: plan.precio_mensual.toFixed(2),
    moneda: 'USD',
    dias_prueba: plan.dias_prueba,
    nivel_soporte: plan.nivel_soporte || 'GENERAL',
    renovacion_automatica_default: plan.renovacion_automatica_default,
    orden_visualizacion: plan.orden_visualizacion,
    activo: plan.activo,
    disponible_venta: plan.disponible_venta,
    modules: plan.modules,
    limits: plan.limits,
  }
}

function messageFor(error: unknown): string {
  if (error instanceof ApiRequestError && error.code === 'ADMIN_STEP_UP_INVALID') {
    return 'El código no es válido o ya venció. Revisa tu aplicación de autenticación e intenta de nuevo.'
  }
  return error instanceof Error ? error.message : 'No pudimos completar la operación. Intenta nuevamente.'
}

export function AdminPlansScreen() {
  const [tab, setTab] = useState<PlanTab>('plans')
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [plans, setPlans] = useState<PlanRecord[]>([])
  const [modules, setModules] = useState<AdminPlansCatalog['modules']>([])
  const [roles, setRoles] = useState<AdminRolePermissions['roles']>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadNonce, setReloadNonce] = useState(0)
  const [editing, setEditing] = useState<PlanRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [viewing, setViewing] = useState<PlanRecord | null>(null)
  const [deleting, setDeleting] = useState<PlanRecord | null>(null)
  const [deleteTotpCode, setDeleteTotpCode] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deletingPlan, setDeletingPlan] = useState(false)

  useEffect(() => {
    let current = true
    void Promise.all([getAdminPlans(), getAdminRolePermissions()])
      .then(([catalog, permissions]) => {
        if (!current) return
        setPlans(catalog.items.map(toPlanRecord))
        setModules(catalog.modules)
        setRoles(permissions.roles)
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

  const activeCount = plans.filter((plan) => plan.activo).length
  const userCount = plans.reduce((total, plan) => total + plan.users, 0)
  const latest = [...plans].sort((left, right) => right.updated_at.localeCompare(left.updated_at))[0]?.updated_at
  const planRows = useMemo(
    () => plans.filter((plan) => matchesQuery(plan, deferredSearch, ['nombre', 'codigo', 'descripcion', 'nivel_soporte'])),
    [deferredSearch, plans],
  )
  const usageRows = useMemo<UsageRow[]>(() => plans.map((plan) => ({
    id: plan.id,
    plan: plan.nombre,
    users: plan.users,
    subscriptions: plan.suscripciones_protegidas,
    pendingPayments: plan.pagos_pendientes,
    modules: plan.modules.length,
    updated_at: plan.updated_at,
  })), [plans])

  const openPlan = (plan: PlanRecord | null) => {
    setEditing(plan)
    setDialogOpen(true)
  }
  const closePlan = () => {
    if (editing) setEditing(null)
    setDialogOpen(false)
  }
  const savePlan = async (plan: PlanRecord, totpCode: string) => {
    await stepUpAdminAuthorization(totpCode)
    const payload = toPlanWrite(plan)
    if (editing) await updateAdminPlan(editing.id, payload)
    else await createAdminPlan(payload)
    reloadCatalog()
  }
  const openDeleteConfirmation = (plan: PlanRecord) => {
    setDeleteTotpCode('')
    setDeleteError('')
    setDeleting(plan)
  }
  const confirmDelete = async () => {
    if (!deleting || deletingPlan || deleting.codigo === 'ESENCIAL' || deleting.users > 0) return
    if (!/^\d{6,8}$/.test(deleteTotpCode)) {
      setDeleteError('Ingresa un código de 6 a 8 dígitos.')
      return
    }
    setDeletingPlan(true)
    setDeleteError('')
    try {
      await stepUpAdminAuthorization(deleteTotpCode)
      await deleteAdminPlan(deleting.id)
      setDeleting(null)
      setDeleteTotpCode('')
      reloadCatalog()
    } catch (error) {
      setDeleteError(messageFor(error))
    } finally {
      setDeletingPlan(false)
    }
  }

  const planColumns: AdminTableColumn<PlanRecord>[] = [
    {
      id: 'plan',
      header: 'Plan',
      cell: (row) => <div><strong>{row.nombre}</strong><small>{row.codigo} · {row.descripcion}</small></div>,
    },
    { id: 'price', header: 'Precio mensual', cell: (row) => formatMoney(row.precio_mensual, row.moneda) },
    {
      id: 'companies',
      header: 'Empresas',
      cell: (row) => (row.limits.EMPRESAS ?? 0) >= 999 ? 'Ilimitadas' : formatNumber(row.limits.EMPRESAS ?? 0),
    },
    {
      id: 'simulations',
      header: 'Simulaciones',
      cell: (row) => (row.limits.SIMULACIONES_MENSUALES ?? 0) >= 999
        ? 'Ilimitadas'
        : `${formatNumber(row.limits.SIMULACIONES_MENSUALES ?? 0)} / mes`,
    },
    { id: 'support', header: 'Soporte', cell: (row) => row.nivel_soporte.replace(/_/g, ' ') },
    { id: 'modules', header: 'Módulos', cell: (row) => `${row.modules.length} / ${modules.length}` },
    {
      id: 'state',
      header: 'Estado',
      cell: (row) => <div className="flex flex-wrap gap-1">
        <AdminStatusBadge status={row.activo ? 'ACTIVO' : 'INACTIVO'} />
        {!row.disponible_venta ? <AdminStatusBadge status="OCULTO VENTAS" /> : null}
      </div>,
    },
  ]
  const usageColumns: AdminTableColumn<UsageRow>[] = [
    { id: 'plan', header: 'Plan', cell: (row) => row.plan },
    { id: 'users', header: 'Usuarios con historial', cell: (row) => formatNumber(row.users) },
    { id: 'subscriptions', header: 'Suscripciones protegidas', cell: (row) => formatNumber(row.subscriptions) },
    { id: 'payments', header: 'Pagos pendientes', cell: (row) => formatNumber(row.pendingPayments) },
    { id: 'modules', header: 'Módulos habilitados', cell: (row) => `${row.modules} / ${modules.length}` },
    { id: 'updated', header: 'Actualización', cell: (row) => formatDate(row.updated_at) },
  ]
  const permissionColumns: AdminTableColumn<AdminRolePermissions['roles'][number]>[] = [
    {
      id: 'role',
      header: 'Rol',
      cell: (row) => <div><strong>{row.nombre}</strong><small>{row.codigo} · {row.permissions.length} permisos asignados</small></div>,
    },
    {
      id: 'permissions',
      header: 'Permisos por rol',
      cell: (row) => <div className="flex flex-wrap gap-2">
        {row.permissions.map((permission) => <span className="rounded-md border border-line px-2 py-1 text-xs" key={permission}>{permission}</span>)}
        {row.permissions.length === 0 ? <span className="text-sm text-ink-600">Sin permisos activos</span> : null}
      </div>,
    },
  ]
  const exportPlans = () => downloadExcel(
    'Planes y límites',
    ['Plan', 'Código', 'Precio', 'Empresas', 'Simulaciones', 'Soporte', 'Módulos', 'Estado', 'Venta'],
    planRows.map((plan) => [
      plan.nombre,
      plan.codigo,
      plan.precio_mensual,
      plan.limits.EMPRESAS ?? 0,
      plan.limits.SIMULACIONES_MENSUALES ?? 0,
      plan.nivel_soporte.replace(/_/g, ' '),
      plan.modules.length,
      plan.activo ? 'ACTIVO' : 'INACTIVO',
      plan.disponible_venta ? 'DISPONIBLE' : 'OCULTO',
    ]),
    'safe-planes',
  )
  const deleteBlocked = Boolean(deleting && (deleting.codigo === 'ESENCIAL' || deleting.users > 0))

  return <>
    <AdminPageHeader
      title="Planes y permisos"
      description="Administra planes, límites, módulos y permisos de acceso desde una sola vista."
      actions={!loading && !loadError && tab === 'plans'
        ? <AdminButton variant="primary" onClick={() => openPlan(null)}><Plus aria-hidden="true" size={16} />Crear plan</AdminButton>
        : undefined}
    />
    {loading ? <p role="status" className="mt-5">Cargando planes y permisos…</p> : null}
    {!loading && loadError ? <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p>{loadError}</p>
      <AdminButton onClick={reloadCatalog}>Reintentar</AdminButton>
    </div> : null}
    {!loading && !loadError ? <>
      <div className="admin-kpi-grid mt-5">
        <AdminKpiCard item={{ title: 'Planes activos', value: activeCount, note: 'planes con entitlements habilitados', icon: ShieldCheck }} />
        <AdminKpiCard item={{ title: 'Usuarios en planes', value: formatNumber(userCount), note: 'usuarios con historial de plan', icon: UsersRound }} />
        <AdminKpiCard item={{ title: 'Módulos configurables', value: modules.length, note: 'capacidades activas del catálogo', icon: Boxes }} />
        <AdminKpiCard item={{ title: 'Última actualización', value: latest ? formatDate(latest) : '—', note: 'cambio registrado', icon: CalendarClock }} />
      </div>
      <AdminCard className="mt-5">
        <AdminTabs
          ariaLabel="Gestión de planes"
          value={tab}
          onChange={(value) => { setTab(value as PlanTab); setSearch('') }}
          items={[
            { value: 'plans', label: 'Planes y límites', count: plans.length },
            { value: 'usage', label: 'Métricas por plan' },
            { value: 'permissions', label: 'Permisos por rol' },
          ]}
        >
          {tab === 'plans' ? <>
            <div className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div><h2>Planes disponibles</h2><p>Precio, límites y funcionalidades incluidas en cada nivel.</p></div>
            </div>
            <AdminFilterBar
              search={search}
              onSearch={setSearch}
              searchPlaceholder="Buscar plan, código o soporte"
              actions={<>
                <AdminButton size="sm" variant="ghost" onClick={() => setSearch('')}><RefreshCcw aria-hidden="true" size={15} />Limpiar</AdminButton>
                <AdminButton size="sm" onClick={exportPlans}><Download aria-hidden="true" size={15} />Exportar Excel</AdminButton>
              </>}
            />
            <AdminDataTable
              rows={planRows}
              columns={planColumns}
              rowKey={(row) => row.id}
              caption="Planes y límites configurados"
              pageSize={6}
              itemLabel="planes"
              renderActions={(row) => <>
                <AdminButton size="icon" variant="ghost" onClick={() => setViewing(row)} aria-label={`Ver plan ${row.nombre}`}><Eye aria-hidden="true" size={16} /></AdminButton>
                <AdminButton size="icon" variant="ghost" onClick={() => openPlan(row)} aria-label={`Editar ${row.nombre}`}><Edit3 aria-hidden="true" size={16} /></AdminButton>
                <AdminButton size="icon" variant="ghost" onClick={() => openDeleteConfirmation(row)} aria-label={`Eliminar plan ${row.nombre}`}><Trash2 aria-hidden="true" size={16} /></AdminButton>
              </>}
              actionsLabel="Acciones"
            />
          </> : null}
          {tab === 'usage' ? <>
            <div className="p-4"><h2>Métricas por plan</h2><p>Conteos agregados de uso y dependencias contractuales.</p></div>
            <AdminDataTable rows={usageRows} columns={usageColumns} rowKey={(row) => row.id} caption="Métricas agregadas por plan" pageSize={6} itemLabel="planes" />
          </> : null}
          {tab === 'permissions' ? <>
            <div className="p-4"><h2>Permisos por rol</h2><p>Matriz de acceso de solo lectura, cargada desde el catálogo de permisos activo.</p></div>
            <AdminDataTable rows={roles} columns={permissionColumns} rowKey={(row) => row.codigo} caption="Permisos por rol" pageSize={6} itemLabel="roles" />
            <section className="border-t border-line p-4">
              <h3>Módulos del sistema</h3><p>Catálogo activo de capacidades configurables.</p>
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {modules.map((module) => <AdminCard className="p-3" key={module.codigo}>
                  <strong>{module.nombre}</strong><p>{module.descripcion ?? 'Sin descripción.'}</p><code>{module.codigo}</code>
                </AdminCard>)}
              </div>
            </section>
          </> : null}
        </AdminTabs>
      </AdminCard>
    </> : null}

    {dialogOpen ? <AdminPlanDialog
      key={editing?.id ?? 'new-plan'}
      plan={editing}
      open={dialogOpen}
      onClose={closePlan}
      modules={modules}
      existingPlans={plans}
      nextOrder={plans.length + 1}
      onSave={savePlan}
    /> : null}
    <AdminDialog
      open={Boolean(viewing)}
      title={viewing?.nombre ?? 'Detalle del plan'}
      description={viewing?.descripcion}
      onClose={() => setViewing(null)}
      wide
      footer={<AdminButton onClick={() => setViewing(null)}>Cerrar</AdminButton>}
    >
      {viewing ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div><span>Código</span><strong className="block">{viewing.codigo}</strong></div>
        <div><span>Precio mensual</span><strong className="block">{formatMoney(viewing.precio_mensual, viewing.moneda)}</strong></div>
        <div><span>Días de prueba</span><strong className="block">{viewing.dias_prueba} días</strong></div>
        <div><span>Soporte</span><strong className="block">{viewing.nivel_soporte.replace(/_/g, ' ')}</strong></div>
        <div><span>Renovación automática</span><strong className="block">{viewing.renovacion_automatica_default ? 'Activada' : 'Desactivada'}</strong></div>
        <div><span>Estado</span><AdminStatusBadge status={viewing.activo ? 'ACTIVO' : 'INACTIVO'} /></div>
        <div><span>Nuevas ventas</span><AdminStatusBadge status={viewing.disponible_venta ? 'DISPONIBLE' : 'OCULTO'} /></div>
        <div><span>Usuarios con historial</span><strong className="block">{formatNumber(viewing.users)}</strong></div>
        <div><span>Suscripciones protegidas</span><strong className="block">{formatNumber(viewing.suscripciones_protegidas)}</strong></div>
        <div><span>Pagos pendientes</span><strong className="block">{formatNumber(viewing.pagos_pendientes)}</strong></div>
        <div className="md:col-span-2">
          <span>Módulos habilitados</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {viewing.modules.map((code) => <span className="rounded-md border border-line px-2 py-1 text-xs" key={code}>{modules.find((module) => module.codigo === code)?.nombre ?? code}</span>)}
          </div>
        </div>
        <div className="md:col-span-2">
          <span>Límites</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(viewing.limits).map(([code, value]) => <span className="rounded-md border border-line px-2 py-1 text-xs" key={code}>{limitLabel(code)}: {limitValue(value)}</span>)}
          </div>
        </div>
      </div> : null}
    </AdminDialog>
    <AdminDialog
      open={Boolean(deleting)}
      title="Eliminar plan"
      description="La eliminación es permanente y requiere verificación MFA."
      onClose={() => { if (!deletingPlan) setDeleting(null) }}
      footer={deleteBlocked
        ? <AdminButton onClick={() => setDeleting(null)}>Entendido</AdminButton>
        : <>
          <AdminButton disabled={deletingPlan} onClick={() => setDeleting(null)}>Cancelar</AdminButton>
          <AdminButton variant="danger" disabled={deletingPlan || !/^\d{6,8}$/.test(deleteTotpCode)} onClick={() => { void confirmDelete() }}>
            {deletingPlan ? 'Eliminando…' : 'Eliminar plan'}
          </AdminButton>
        </>}
    >
      {deleteBlocked
        ? <p role="note">{deleting?.codigo === 'ESENCIAL'
          ? 'El plan ESENCIAL es permanente y no se puede eliminar.'
          : 'El plan tiene historial de suscripciones o pagos y no se puede eliminar.'}</p>
        : <>
          <p>¿Deseas eliminar <strong>{deleting?.nombre}</strong>? Esta acción no se puede deshacer.</p>
          <div className="form-field mt-4">
            <label htmlFor="admin-plan-delete-totp">Código de autenticación</label>
            <input
              id="admin-plan-delete-totp"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6,8}"
              maxLength={8}
              value={deleteTotpCode}
              disabled={deletingPlan}
              onChange={(event) => { setDeleteTotpCode(event.target.value.replace(/\D/g, '').slice(0, 8)); setDeleteError('') }}
            />
          </div>
          <p className="text-sm text-ink-600">Confirma la eliminación con el código de tu aplicación MFA.</p>
          {deleteError ? <p role="alert">{deleteError}</p> : null}
        </>}
    </AdminDialog>
  </>
}
