import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Boxes, Download, Edit3, Eye, Plus, RefreshCcw, ShieldCheck, Trash2, UsersRound } from 'lucide-react'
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
import { etiqueta } from '@/portal/admin/lib/etiquetas'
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
import { AYUDA_PLANES } from './ayudas-campos'

type PlanTab = 'plans' | 'usage' | 'permissions'
type UsageRow = {
  id: string
  plan: string
  currentUsers: number
  currentSubscriptions: number
  trialUsers: number
  trialSubscriptions: number
  scheduledUsers: number
  scheduledSubscriptions: number
  historicalUsers: number
  protectedSubscriptions: number
  pendingPayments: number
  modules: number
  updated_at: string
}

const limitLabel = (code: string) => etiqueta(code)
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
  const [accountCount, setAccountCount] = useState(0)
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
        setAccountCount(catalog.accounts_with_plan)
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

  const activeCount = plans.filter((plan) => plan.disponible_comercialmente).length
  const latest = [...plans].sort((left, right) => right.updated_at.localeCompare(left.updated_at))[0]?.updated_at
  const planRows = useMemo(
    () => plans.filter((plan) => matchesQuery(plan, deferredSearch, ['nombre', 'codigo', 'descripcion', 'nivel_soporte'])),
    [deferredSearch, plans],
  )
  const usageRows = useMemo<UsageRow[]>(() => plans.map((plan) => ({
    id: plan.id,
    plan: plan.nombre,
    currentUsers: plan.current_users,
    currentSubscriptions: plan.current_subscriptions,
    trialUsers: plan.trial_users,
    trialSubscriptions: plan.trial_subscriptions,
    scheduledUsers: plan.scheduled_users,
    scheduledSubscriptions: plan.scheduled_subscriptions,
    historicalUsers: plan.historical_users,
    protectedSubscriptions: plan.suscripciones_protegidas,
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
      sortValue: (row) => row.nombre,
      cell: (row) => <div><strong>{row.nombre}</strong><small>{row.descripcion || row.codigo}</small></div>,
    },
    { id: 'price', header: 'Precio mensual', sortValue: (row) => row.precio_mensual, cell: (row) => formatMoney(row.precio_mensual, row.moneda) },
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
    { id: 'support', header: 'Soporte', cell: (row) => etiqueta(row.nivel_soporte) },
    { id: 'modules', header: 'Módulos', cell: (row) => `${row.modules.length} / ${modules.length}` },
    {
      id: 'state',
      header: 'Estado',
      cell: (row) => <div className="flex flex-wrap gap-1">
        <AdminStatusBadge status={row.activo ? 'ACTIVO' : 'INACTIVO'} />
        {!row.disponible_comercialmente ? <AdminStatusBadge status="No disponible para ventas" tone="neutral" /> : null}
      </div>,
    },
  ]
  const usageColumns: AdminTableColumn<UsageRow>[] = [
    { id: 'plan', header: 'Plan', sortValue: (row) => row.plan, cell: (row) => <strong className="font-semibold text-ink-900">{row.plan}</strong> },
    { id: 'current', header: 'Vigentes', cell: (row) => `${formatNumber(row.currentUsers)} cuentas · ${formatNumber(row.currentSubscriptions)} suscripciones` },
    { id: 'trial', header: 'Pruebas', cell: (row) => `${formatNumber(row.trialUsers)} cuentas · ${formatNumber(row.trialSubscriptions)} suscripciones` },
    { id: 'scheduled', header: 'Programadas', cell: (row) => `${formatNumber(row.scheduledUsers)} cuentas · ${formatNumber(row.scheduledSubscriptions)} suscripciones` },
    { id: 'history', header: 'Historial', sortValue: (row) => row.historicalUsers, cell: (row) => formatNumber(row.historicalUsers) },
    { id: 'subscriptions', header: 'Suscripciones protegidas', cell: (row) => formatNumber(row.protectedSubscriptions) },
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
        {row.permissions.map((permission) => <code className="rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink-700" key={permission}>{permission}</code>)}
        {row.permissions.length === 0 ? <span className="text-[13px] text-ink-700">Sin permisos activos</span> : null}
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
      etiqueta(plan.nivel_soporte),
      plan.modules.length,
      plan.activo ? 'Activo' : 'Inactivo',
      plan.disponible_comercialmente ? 'Disponible' : 'No disponible',
    ]),
    'safe-planes',
  )
  const deleteBlocked = Boolean(deleting && (deleting.codigo === 'ESENCIAL' || deleting.users > 0))

  return <>
    <AdminPageHeader
      title="Planes y permisos"
      description={`Administra planes, límites, módulos y permisos de acceso.${latest && !loading ? ` Último cambio: ${formatDate(latest)}.` : ''}`}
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
        <AdminKpiCard item={{ title: 'Planes disponibles', value: activeCount, note: 'Activos y habilitados para venta', icon: ShieldCheck, ayuda: AYUDA_PLANES.activos }} />
        <AdminKpiCard item={{ title: 'Cuentas con suscripción', value: accountCount, note: 'Cuentas únicas con historial de suscripción', icon: UsersRound, ayuda: AYUDA_PLANES.usuarios }} />
        <AdminKpiCard item={{ title: 'Módulos configurables', value: modules.length, note: 'Funciones que se pueden incluir en un plan', icon: Boxes, ayuda: AYUDA_PLANES.modulos }} />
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
              <div><h2 className="text-[15px] font-semibold text-ink-900">Planes disponibles</h2><p className="mt-0.5 text-[13px] text-ink-700">Precio, límites y funciones incluidas en cada nivel.</p></div>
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
            <div className="p-4"><h2 className="text-[15px] font-semibold text-ink-900">Métricas por plan</h2><p className="mt-0.5 text-[13px] text-ink-700">Cuántas cuentas usan cada plan y qué compromisos lo protegen de cambios.</p></div>
            <AdminDataTable rows={usageRows} columns={usageColumns} rowKey={(row) => row.id} caption="Métricas agregadas por plan" pageSize={6} itemLabel="planes" />
          </> : null}
          {tab === 'permissions' ? <>
            <div className="p-4"><h2 className="text-[15px] font-semibold text-ink-900">Permisos por rol</h2><p className="mt-0.5 text-[13px] text-ink-700">Qué puede hacer cada rol. Esta matriz es de solo lectura.</p></div>
            <AdminDataTable rows={roles} columns={permissionColumns} rowKey={(row) => row.codigo} caption="Permisos por rol" pageSize={6} itemLabel="roles" />
            <section className="border-t border-line p-4">
              <h3 className="text-[15px] font-semibold text-ink-900">Módulos del sistema</h3><p className="mt-0.5 text-[13px] text-ink-700">Funciones que se pueden activar en cada plan.</p>
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {modules.map((module) => <AdminCard className="p-3" key={module.codigo}>
                  <strong className="text-[14px] font-semibold text-ink-900">{module.nombre}</strong><p className="mt-1 text-[13px] text-ink-700">{module.descripcion ?? 'Sin descripción.'}</p><code className="mt-2 inline-block text-[12px] text-ink-500">{module.codigo}</code>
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
      {viewing ? <div className="grid grid-cols-1 gap-5">
        <dl className="detail-list">
          <div className="detail-row"><dt>Código</dt><dd>{viewing.codigo}</dd></div>
          <div className="detail-row"><dt>Precio mensual</dt><dd>{formatMoney(viewing.precio_mensual, viewing.moneda)}</dd></div>
          <div className="detail-row"><dt>Días de prueba</dt><dd>{viewing.dias_prueba} días</dd></div>
          <div className="detail-row"><dt>Soporte</dt><dd>{etiqueta(viewing.nivel_soporte)}</dd></div>
          <div className="detail-row"><dt>Renovación automática</dt><dd>{viewing.renovacion_automatica_default ? 'Activada' : 'Desactivada'}</dd></div>
          <div className="detail-row"><dt>Estado</dt><dd className="flex flex-wrap gap-1.5"><AdminStatusBadge status={viewing.activo ? 'ACTIVO' : 'INACTIVO'} /><AdminStatusBadge status={viewing.disponible_comercialmente ? 'Disponible para ventas' : 'No disponible para ventas'} tone={viewing.disponible_comercialmente ? 'success' : 'neutral'} /></dd></div>
          <div className="detail-row"><dt>Usuarios con historial</dt><dd>{formatNumber(viewing.users)}</dd></div>
          <div className="detail-row"><dt>Suscripciones protegidas</dt><dd>{formatNumber(viewing.suscripciones_protegidas)}</dd></div>
          <div className="detail-row"><dt>Pagos pendientes</dt><dd>{formatNumber(viewing.pagos_pendientes)}</dd></div>
        </dl>
        <div>
          <h3 className="text-[13px] font-semibold text-ink-900">Módulos habilitados</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {viewing.modules.map((code) => <span className="rounded-full bg-surface px-2.5 py-1 text-[12px] font-medium text-ink-700" key={code}>{modules.find((module) => module.codigo === code)?.nombre ?? etiqueta(code)}</span>)}
          </div>
        </div>
        <div>
          <h3 className="text-[13px] font-semibold text-ink-900">Límites</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(viewing.limits).map(([code, value]) => <span className="rounded-full bg-surface px-2.5 py-1 text-[12px] font-medium text-ink-700" key={code}>{limitLabel(code)}: {limitValue(value)}</span>)}
          </div>
        </div>
      </div> : null}
    </AdminDialog>
    <AdminDialog
      open={Boolean(deleting)}
      title="Eliminar plan"
      description="La eliminación es permanente y pide tu código de verificación."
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
          ? 'El plan Esencial es el plan base y no se puede eliminar.'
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
          <p className="mt-2 text-[13px] text-ink-700">Escribe el código de 6 dígitos de tu aplicación de autenticación.</p>
          {deleteError ? <p role="alert">{deleteError}</p> : null}
        </>}
    </AdminDialog>
  </>
}
