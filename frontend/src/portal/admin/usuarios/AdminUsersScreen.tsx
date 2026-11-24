import { useDeferredValue, useEffect, useState } from 'react'
import { Building2, Download, Eye, RefreshCcw, UsersRound } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import {
  getAdminManagedCollaborators,
  getAdminManagedCompanies,
  getAdminManagedUsers,
  stepUpAdminAuthorization,
  updateAdminManagedUserState,
  type AdminManagedCollaborator,
  type AdminManagedCompany,
  type AdminManagedUser,
  type AdminManagementPage,
} from '@/api/public'
import { ApiRequestError } from '@/api/public'
import { downloadExcel } from '@/portal/admin/lib/exportExcel'
import { formatCompanySize, formatDate } from '@/portal/admin/lib/format'
import { AdminDataTable, type AdminTableColumn } from '@/portal/admin/components/data/AdminDataTable'
import { AdminFilterBar } from '@/portal/admin/components/data/AdminFilterBar'
import { AdminSelectFilter } from '@/portal/admin/components/data/AdminSelectFilter'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminCard } from '@/portal/admin/components/ui/AdminCard'
import { AdminKpiCard } from '@/portal/admin/components/ui/AdminKpiCard'
import { AdminPageHeader } from '@/portal/admin/components/ui/AdminPageHeader'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { AdminTabs } from '@/portal/admin/components/ui/AdminTabs'
import { AdminDialog } from '@/portal/admin/components/ui/AdminDialog'
import { AdminApplicationsPanel } from './AdminApplicationsPanel'
import { AdminDeletionRequestsPanel } from './AdminDeletionRequestsPanel'

type UserTab = 'companies' | 'collaborators' | 'applications' | 'deletions' | 'tour'
type ManagedPage = AdminManagementPage<AdminManagedCompany | AdminManagedCollaborator | AdminManagedUser>
type DetailTarget =
  | { kind: 'company'; record: AdminManagedCompany }
  | { kind: 'collaborator'; record: AdminManagedCollaborator }
  | { kind: 'user'; record: AdminManagedUser }
  | null
type PendingStateChange = {
  id: string
  name: string
  nextState: 'ACTIVO' | 'SUSPENDIDO'
  isCollaborator: boolean
  activeAppointments: number
} | null

const userTabs: UserTab[] = ['companies', 'collaborators', 'applications', 'deletions', 'tour']
const selfContainedTabs: UserTab[] = ['applications', 'deletions']
const tabIsValid = (value: string | null): value is UserTab =>
  value !== null && userTabs.includes(value as UserTab)
const pageSize = 10

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : 'No pudimos completar la solicitud. Intenta nuevamente.'
}

function accountStateAction(state: string): 'ACTIVO' | 'SUSPENDIDO' | null {
  if (state === 'ACTIVO') return 'SUSPENDIDO'
  if (state === 'SUSPENDIDO') return 'ACTIVO'
  return null
}

function DetailRow({ label, value }: { label: string; value: string | number | null | undefined }) {
  return <div className="detail-row"><dt>{label}</dt><dd>{value || '—'}</dd></div>
}

export function AdminUsersScreen() {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const tab: UserTab = tabIsValid(requestedTab) ? requestedTab : 'companies'
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [status, setStatus] = useState('Todos')
  const [page, setPage] = useState(1)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [loadErrorKey, setLoadErrorKey] = useState('')
  const [settledRequestKey, setSettledRequestKey] = useState('')
  const [companyPage, setCompanyPage] = useState<AdminManagementPage<AdminManagedCompany> | null>(null)
  const [collaboratorPage, setCollaboratorPage] =
    useState<AdminManagementPage<AdminManagedCollaborator> | null>(null)
  const [companyTotal, setCompanyTotal] = useState<number | null>(null)
  const [collaboratorTotal, setCollaboratorTotal] = useState<number | null>(null)
  const [userPage, setUserPage] = useState<AdminManagementPage<AdminManagedUser> | null>(null)
  const [detail, setDetail] = useState<DetailTarget>(null)
  const [pendingStateChange, setPendingStateChange] = useState<PendingStateChange>(null)
  const [totpCode, setTotpCode] = useState('')
  const [savingState, setSavingState] = useState(false)
  const [stateError, setStateError] = useState('')
  const requestKey = JSON.stringify([tab, page, deferredSearch, status, reloadNonce])
  const selfContained = selfContainedTabs.includes(tab)
  const loading = !selfContained && settledRequestKey !== requestKey && loadErrorKey !== requestKey
  const requestError = loadErrorKey === requestKey ? loadError : ''

  useEffect(() => {
    const nextTab = tabIsValid(requestedTab) ? requestedTab : 'companies'
    if (requestedTab !== nextTab) setSearchParams({ tab: nextTab }, { replace: true })
  }, [requestedTab, setSearchParams])

  useEffect(() => {
    if (selfContainedTabs.includes(tab)) {
      return
    }
    let current = true
    const query = { page, pageSize, q: deferredSearch }
    const load: Promise<ManagedPage> = tab === 'companies'
      ? getAdminManagedCompanies({ ...query, state: status === 'Todos' ? undefined : status as AdminManagedCompany['estado'] })
      : tab === 'collaborators'
        ? getAdminManagedCollaborators({ ...query, accountState: status === 'Todos' ? undefined : status as AdminManagedUser['estado'] })
        : getAdminManagedUsers({ ...query, state: status === 'Todos' ? undefined : status as AdminManagedUser['estado'], withoutCompany: true })
    void load.then((result) => {
      if (!current) return
      if (tab === 'companies') {
        const companies = result as AdminManagementPage<AdminManagedCompany>
        setCompanyPage(companies)
        setCompanyTotal(companies.total)
      } else if (tab === 'collaborators') {
        const collaborators = result as AdminManagementPage<AdminManagedCollaborator>
        setCollaboratorPage(collaborators)
        setCollaboratorTotal(collaborators.total)
      }
      else setUserPage(result as AdminManagementPage<AdminManagedUser>)
      setSettledRequestKey(requestKey)
      setLoadError('')
      setLoadErrorKey('')
    }).catch((error: unknown) => {
      if (current) {
        setLoadError(messageFor(error))
        setLoadErrorKey(requestKey)
      }
    })
    return () => { current = false }
  }, [tab, page, deferredSearch, status, reloadNonce, requestKey])

  useEffect(() => {
    let current = true
    const summaryQuery = { page: 1, pageSize: 1, q: '' }
    if (tab !== 'companies') {
      void getAdminManagedCompanies(summaryQuery)
        .then((result) => { if (current) setCompanyTotal(result.total) })
        .catch(() => undefined)
    }
    if (tab !== 'collaborators') {
      void getAdminManagedCollaborators(summaryQuery)
        .then((result) => { if (current) setCollaboratorTotal(result.total) })
        .catch(() => undefined)
    }
    return () => { current = false }
  }, [tab, reloadNonce])

  const resetFilters = () => { setSearch(''); setStatus('Todos'); setPage(1) }
  const selectTab = (nextTab: UserTab) => {
    setSearchParams({ tab: nextTab }, { replace: true })
    setSearch('')
    setStatus('Todos')
    setPage(1)
  }
  const companyColumns: AdminTableColumn<AdminManagedCompany>[] = [
    { id: 'company', header: 'Empresa', cell: (row) => <div><strong>{row.nombre_comercial}</strong><small>{row.ruc}</small></div> },
    { id: 'owner', header: 'Responsable', cell: (row) => <div><span>{row.owner_nombres} {row.owner_apellidos}</span><small>{row.owner_correo}</small></div> },
    { id: 'plan', header: 'Plan', cell: (row) => <div><span>{row.plan}</span>{row.next_plan && row.next_plan_effective_at ? <small>Cambio programado a {row.next_plan} · {formatDate(row.next_plan_effective_at)}</small> : null}</div> },
    { id: 'subscription', header: 'Suscripción', cell: (row) => <AdminStatusBadge status={row.subscription_state} /> },
    { id: 'owner-state', header: 'Estado de la cuenta', cell: (row) => <AdminStatusBadge status={row.owner_estado} /> },
    { id: 'state', header: 'Estado de la empresa', cell: (row) => <AdminStatusBadge status={row.estado} /> },
    { id: 'created', header: 'Registro', cell: (row) => formatDate(row.created_at) },
  ]
  const collaboratorColumns: AdminTableColumn<AdminManagedCollaborator>[] = [
    { id: 'professional', header: 'Profesional', cell: (row) => <div><strong>{row.nombres} {row.apellidos}</strong><small>{row.profesion}</small></div> },
    { id: 'email', header: 'Correo', cell: (row) => row.correo },
    { id: 'specialty', header: 'Especialidad', cell: (row) => {
      const primarySpecialty = row.specialties[0]
      const showArea = primarySpecialty && primarySpecialty.trim().toLocaleLowerCase('es') !== row.area_especializacion.trim().toLocaleLowerCase('es')
      return <div><span>{primarySpecialty ?? row.area_especializacion}</span>{showArea ? <small>{row.area_especializacion}</small> : null}</div>
    } },
    { id: 'state', header: 'Cuenta', cell: (row) => <AdminStatusBadge status={row.account_state} /> },
    { id: 'profile', header: 'Perfil', cell: (row) => <AdminStatusBadge status={row.estado} /> },
    { id: 'created', header: 'Registro', cell: (row) => formatDate(row.created_at) },
  ]
  const userColumns: AdminTableColumn<AdminManagedUser>[] = [
    { id: 'user', header: 'Usuario', cell: (row) => <div><strong>{row.nombres} {row.apellidos}</strong><small>{row.ciudad ?? '—'}, {row.pais ?? '—'}</small></div> },
    { id: 'email', header: 'Correo', cell: (row) => row.correo },
    { id: 'verified', header: 'Correo verificado', cell: (row) => row.correo_verificado ? 'Sí' : 'Pendiente' },
    { id: 'state', header: 'Estado', cell: (row) => <AdminStatusBadge status={row.estado} /> },
    { id: 'created', header: 'Registro', cell: (row) => formatDate(row.created_at) },
    { id: 'access', header: 'Último acceso', cell: (row) => formatDate(row.ultimo_acceso, true) },
  ]

  const rowsForExport = tab === 'companies'
    ? (companyPage?.items ?? []).map((row) => [row.nombre_comercial, row.ruc, row.ciudad, row.plan, row.next_plan ?? '', row.next_plan_effective_at ?? '', row.subscription_state, row.owner_estado, row.estado, row.created_at])
    : tab === 'collaborators'
      ? (collaboratorPage?.items ?? []).map((row) => [`${row.nombres} ${row.apellidos}`, row.correo, row.profesion, row.specialties.join(', '), row.account_state, row.estado, row.created_at])
      : (userPage?.items ?? []).map((row) => [`${row.nombres} ${row.apellidos}`, row.correo, row.ciudad, row.correo_verificado ? 'Verificado' : 'Pendiente', row.estado, row.created_at])
  const exportHeaders = tab === 'companies'
    ? ['Empresa', 'RUC', 'Ciudad', 'Plan', 'Cambio programado', 'Fecha de cambio', 'Suscripción', 'Estado de la cuenta', 'Estado de la empresa', 'Registro']
    : tab === 'collaborators'
      ? ['Profesional', 'Correo', 'Profesión', 'Especialidades', 'Cuenta', 'Perfil', 'Registro']
      : ['Usuario', 'Correo', 'Ciudad', 'Correo verificado', 'Estado', 'Registro']
  const exportTitle = tab === 'companies' ? 'Empresas' : tab === 'collaborators' ? 'Colaboradores' : 'Usuarios sin empresa'
  const filterBar = (statuses: string[]) => (
    <AdminFilterBar
      search={search}
      onSearch={(value) => { setSearch(value); setPage(1) }}
      searchLabel={`Buscar ${exportTitle}`}
      searchPlaceholder="Buscar por texto"
      actions={selfContained ? undefined : <>
        <AdminButton size="sm" variant="ghost" onClick={resetFilters}><RefreshCcw aria-hidden="true" size={16} />Limpiar filtros</AdminButton>
        <AdminButton size="sm" onClick={() => downloadExcel(exportTitle, exportHeaders, rowsForExport, `safe-${tab}`)}><Download aria-hidden="true" size={16} />Exportar página</AdminButton>
      </>}
    >
      <AdminSelectFilter label="Estado" value={status} options={statuses} onChange={(value) => { setStatus(value); setPage(1) }} />
    </AdminFilterBar>
  )
  const openStateConfirmation = (user: {
    id: string
    nombres: string
    apellidos: string
    estado: string
    isCollaborator?: boolean
    activeAppointments?: number
  }) => {
    const nextState = accountStateAction(user.estado)
    if (!nextState) return
    setStateError('')
    setTotpCode('')
    setPendingStateChange({
      id: user.id,
      name: `${user.nombres} ${user.apellidos}`,
      nextState,
      isCollaborator: user.isCollaborator ?? false,
      activeAppointments: user.activeAppointments ?? 0,
    })
  }
  const submitStateChange = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!pendingStateChange || savingState || !/^\d{6,8}$/.test(totpCode)) return
    setSavingState(true)
    setStateError('')
    try {
      await stepUpAdminAuthorization(totpCode)
      await updateAdminManagedUserState(pendingStateChange.id, pendingStateChange.nextState)
      setPendingStateChange(null)
      setTotpCode('')
      setReloadNonce((value) => value + 1)
    } catch (error) {
      setStateError(error instanceof ApiRequestError && error.code === 'ADMIN_STEP_UP_INVALID'
        ? 'El código no es válido o ya venció. Revisa tu aplicación de autenticación e intenta de nuevo.'
        : messageFor(error))
    } finally {
      setSavingState(false)
    }
  }

  const pageInfo: ManagedPage | null = tab === 'companies' ? companyPage : tab === 'collaborators' ? collaboratorPage : userPage
  const kpis = [
    { title: 'Empresas', value: companyTotal ?? '—', note: 'cuentas empresariales', icon: Building2 },
    { title: 'Colaboradores', value: collaboratorTotal ?? '—', note: 'perfiles profesionales', icon: UsersRound },
  ]

  return <>
    <AdminPageHeader title="Usuarios" description="Consulta cuentas, empresas, colaboradores y solicitudes." />
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{kpis.map((item) => <AdminKpiCard key={item.title} item={item} />)}</div>
    <AdminCard className="mt-5">
      <AdminTabs ariaLabel="Tipos de usuario" value={tab} onChange={selectTab} items={[
        { value: 'companies', label: 'Empresas', count: companyPage?.total },
        { value: 'collaborators', label: 'Colaboradores', count: collaboratorPage?.total },
        { value: 'applications', label: 'Solicitudes' },
        { value: 'deletions', label: 'Eliminación de cuentas' },
        { value: 'tour', label: 'Usuarios sin empresa', count: userPage?.total },
      ]}>
        <div className="p-4">
          {tab === 'companies' ? <>
            <div className="flex flex-wrap items-center justify-between gap-3"><h2>Empresas</h2><p className="text-sm text-ink-600">Las acciones de suspensión y reactivación afectan a la cuenta responsable y requieren MFA.</p></div>
            {filterBar(['Todos', 'ACTIVA', 'INCOMPLETA', 'SUSPENDIDA', 'INACTIVA'])}
            {loading ? <p role="status">Cargando empresas…</p> : requestError ? <div role="alert"><p>{requestError}</p><AdminButton onClick={() => setReloadNonce((value) => value + 1)}>Reintentar</AdminButton></div> : <AdminDataTable rows={companyPage?.items ?? []} columns={companyColumns} pageSize={pageSize} rowKey={(row) => row.id} caption="Empresas administradas" itemLabel="empresas en esta página" renderActions={(row) => <><AdminButton size="icon" variant="ghost" aria-label={`Ver empresa ${row.nombre_comercial}`} onClick={() => setDetail({ kind: 'company', record: row })}><Eye aria-hidden="true" size={16} /></AdminButton>{accountStateAction(row.owner_estado) ? <AdminButton size="sm" variant={row.owner_estado === 'ACTIVO' ? 'danger' : 'success'} onClick={() => openStateConfirmation({ id: row.usuario_id, nombres: row.owner_nombres, apellidos: row.owner_apellidos, estado: row.owner_estado })}>{row.owner_estado === 'ACTIVO' ? 'Suspender cuenta' : 'Reactivar cuenta'}</AdminButton> : null}</>} />}
          </> : null}
          {tab === 'collaborators' ? <>
            <div className="flex flex-wrap items-center justify-between gap-3"><h2>Colaboradores</h2><p className="text-sm text-ink-600">El estado de cuenta requiere verificación TOTP.</p></div>
            {filterBar(['Todos', 'ACTIVO', 'SUSPENDIDO', 'INACTIVO', 'BLOQUEADO'])}
            {loading ? <p role="status">Cargando colaboradores…</p> : requestError ? <div role="alert"><p>{requestError}</p><AdminButton onClick={() => setReloadNonce((value) => value + 1)}>Reintentar</AdminButton></div> : <AdminDataTable rows={collaboratorPage?.items ?? []} columns={collaboratorColumns} pageSize={pageSize} rowKey={(row) => row.id} caption="Colaboradores administrados" itemLabel="colaboradores en esta página" renderActions={(row) => <><AdminButton size="icon" variant="ghost" aria-label={`Ver colaborador ${row.nombres} ${row.apellidos}`} onClick={() => setDetail({ kind: 'collaborator', record: row })}><Eye aria-hidden="true" size={16} /></AdminButton>{accountStateAction(row.account_state) ? <AdminButton size="sm" variant={row.account_state === 'ACTIVO' ? 'danger' : 'success'} onClick={() => openStateConfirmation({ id: row.usuario_id, nombres: row.nombres, apellidos: row.apellidos, estado: row.account_state, isCollaborator: true, activeAppointments: row.active_appointments })}>{row.account_state === 'ACTIVO' ? 'Suspender cuenta' : 'Reactivar cuenta'}</AdminButton> : null}</>} />}
          </> : null}
          {tab === 'tour' ? <>
            <h2>Usuarios sin empresa</h2>
            {filterBar(['Todos', 'ACTIVO', 'SUSPENDIDO', 'INACTIVO', 'BLOQUEADO'])}
            {loading ? <p role="status">Cargando usuarios…</p> : requestError ? <div role="alert"><p>{requestError}</p><AdminButton onClick={() => setReloadNonce((value) => value + 1)}>Reintentar</AdminButton></div> : <AdminDataTable rows={userPage?.items ?? []} columns={userColumns} pageSize={pageSize} rowKey={(row) => row.id} caption="Usuarios sin empresa" itemLabel="usuarios en esta página" renderActions={(row) => <><AdminButton size="icon" variant="ghost" aria-label={`Ver usuario ${row.nombres} ${row.apellidos}`} onClick={() => setDetail({ kind: 'user', record: row })}><Eye aria-hidden="true" size={16} /></AdminButton>{accountStateAction(row.estado) ? <AdminButton size="sm" variant={row.estado === 'ACTIVO' ? 'danger' : 'success'} onClick={() => openStateConfirmation(row)}>{row.estado === 'ACTIVO' ? 'Suspender cuenta' : 'Reactivar cuenta'}</AdminButton> : null}</>} />}
          </> : null}
          {tab === 'applications' ? <>
            <AdminApplicationsPanel />
          </> : null}
          {tab === 'deletions' ? <AdminDeletionRequestsPanel /> : null}
          {!selfContained && !loading && !loadError && pageInfo && pageInfo.total_pages > 1 ? <div className="mt-4 flex items-center justify-between"><span>Página {pageInfo.page} de {pageInfo.total_pages} · {pageInfo.total} resultados</span><div className="flex gap-2"><AdminButton disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</AdminButton><AdminButton disabled={page >= pageInfo.total_pages} onClick={() => setPage((value) => value + 1)}>Siguiente</AdminButton></div></div> : null}
        </div>
      </AdminTabs>
    </AdminCard>

    <AdminDialog open={Boolean(detail)} title={detail ? detail.kind === 'company' ? detail.record.nombre_comercial : `${detail.record.nombres} ${detail.record.apellidos}` : ''} description="Datos cargados desde el backend." onClose={() => setDetail(null)}>
      {detail?.kind === 'company' ? <dl className="detail-list"><DetailRow label="Razón social" value={detail.record.razon_social} /><DetailRow label="RUC" value={detail.record.ruc} /><DetailRow label="Responsable" value={`${detail.record.owner_nombres} ${detail.record.owner_apellidos}`} /><DetailRow label="Correo responsable" value={detail.record.owner_correo} /><DetailRow label="Estado de la cuenta responsable" value={detail.record.owner_estado} /><DetailRow label="Correo empresarial" value={detail.record.correo_empresarial} /><DetailRow label="Teléfono" value={detail.record.telefono_empresarial} /><DetailRow label="Dirección" value={[detail.record.direccion, detail.record.ciudad, detail.record.provincia].filter(Boolean).join(', ')} /><DetailRow label="Actividad económica" value={detail.record.actividad_economica} /><DetailRow label="Estructura societaria" value={detail.record.estructura_societaria} /><DetailRow label="Tamaño de empresa" value={formatCompanySize(detail.record.tamano_empresa)} /><DetailRow label="Estado de la empresa" value={detail.record.estado} /><DetailRow label="Plan" value={detail.record.plan} /><DetailRow label="Suscripción" value={detail.record.subscription_state} /><DetailRow label="Registro" value={formatDate(detail.record.created_at)} /></dl> : null}
      {detail?.kind === 'collaborator' ? <dl className="detail-list"><DetailRow label="Correo" value={detail.record.correo} /><DetailRow label="Profesión" value={detail.record.profesion} /><DetailRow label="Área" value={detail.record.area_especializacion} /><DetailRow label="Especialidades" value={detail.record.specialties.join(', ')} /><DetailRow label="Trabajo actual" value={detail.record.trabajo_actual} /><DetailRow label="Ubicación" value={[detail.record.ciudad_atencion, detail.record.pais_atencion].filter(Boolean).join(', ')} /><DetailRow label="Modalidad" value={detail.record.modalidad_atencion} /><DetailRow label="Experiencia" value={detail.record.anios_experiencia == null ? null : `${detail.record.anios_experiencia} años`} /><DetailRow label="Disponibilidad" value={detail.record.estado_disponibilidad} /><DetailRow label="Marketplace" value={detail.record.visible_marketplace ? 'Visible' : 'Oculto'} /><DetailRow label="Cuenta" value={detail.record.account_state} /><DetailRow label="Perfil" value={detail.record.estado} /><DetailRow label="Registro" value={formatDate(detail.record.created_at)} /></dl> : null}
      {detail?.kind === 'user' ? <dl className="detail-list"><DetailRow label="Correo" value={detail.record.correo} /><DetailRow label="Rol" value={detail.record.role} /><DetailRow label="Teléfono" value={detail.record.telefono} /><DetailRow label="Ubicación" value={[detail.record.ciudad, detail.record.pais].filter(Boolean).join(', ')} /><DetailRow label="Correo verificado" value={detail.record.correo_verificado ? 'Sí' : 'No'} /><DetailRow label="MFA" value={detail.record.mfa_habilitado ? 'Activo' : 'Inactivo'} /><DetailRow label="Estado" value={detail.record.estado} /><DetailRow label="Registro" value={formatDate(detail.record.created_at)} /><DetailRow label="Último acceso" value={formatDate(detail.record.ultimo_acceso, true)} /></dl> : null}
    </AdminDialog>

    <AdminDialog
      open={Boolean(pendingStateChange)}
      title={pendingStateChange?.nextState === 'SUSPENDIDO' ? 'Confirmar suspensión' : 'Confirmar reactivación'}
      description={pendingStateChange ? `Cuenta de ${pendingStateChange.name}. Verifica tu identidad para continuar.` : undefined}
      onClose={() => { if (!savingState) setPendingStateChange(null) }}
      footer={<><AdminButton disabled={savingState} onClick={() => setPendingStateChange(null)}>Cancelar</AdminButton><AdminButton variant={pendingStateChange?.nextState === 'SUSPENDIDO' ? 'danger' : 'success'} disabled={savingState || !/^\d{6,8}$/.test(totpCode)} onClick={() => document.querySelector<HTMLFormElement>('#admin-user-state-form')?.requestSubmit()}>{savingState ? 'Guardando…' : 'Confirmar cambio'}</AdminButton></>}
    >
      <form id="admin-user-state-form" onSubmit={(event) => { void submitStateChange(event) }}>
        {pendingStateChange?.isCollaborator && pendingStateChange.nextState === 'SUSPENDIDO' ? (
          <p role="note" className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            {pendingStateChange.activeAppointments === 0
              ? 'El colaborador no tiene citas vigentes.'
              : `El colaborador tiene ${pendingStateChange.activeAppointments} ${pendingStateChange.activeAppointments === 1 ? 'cita vigente' : 'citas vigentes'}.`}{' '}
            Suspender la cuenta lo ocultará del Marketplace y revocará sus sesiones. La suspensión no cancelará las citas existentes.
          </p>
        ) : null}
        <label className="form-field"><span>Código de autenticación</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} value={totpCode} onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 8))} /></label>
        <p className="text-sm text-ink-600">Se requiere el código de tu aplicación MFA y permiso de administrador vigente.</p>
        {stateError ? <p role="alert">{stateError}</p> : null}
      </form>
    </AdminDialog>
  </>
}
