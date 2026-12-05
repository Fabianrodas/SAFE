import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Mail, Plus, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/auth/AuthContext'
import { usePortalData } from '@/portal/PortalDataContext'
import { updateAccount } from '@/api/public'
import { Card } from '@/portal/components/Card'
import { Migas } from '@/portal/components/Migas'
import { AyudaConfiguracionEmpresa } from './AyudaConfiguracionEmpresa'
import { AYUDA_CONFIGURACION } from './ayudas-campos'

export function EditarCuentaScreen() {
  const navigate = useNavigate()
  const { user, updateUser, logout } = useAuth()
  const { empresas, empresaActiva, setEmpresaActiva, isReadOnlyTour } = usePortalData()
  const [nombres, setNombres] = useState(user?.nombres ?? '')
  const [apellidos, setApellidos] = useState(user?.apellidos ?? '')
  const [correo, setCorreo] = useState(user?.correo ?? '')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  if (!user) return null

  const handleCancelar = () => navigate('/app/configuracion')

  const handleGuardar = async () => {
    setSaveError('')
    const emailChangedAlGuardar = correo.trim().toLowerCase() !== user.correo.toLowerCase()
    if (!isReadOnlyTour && emailChangedAlGuardar && !password) {
      setSaveError('Confirma tu contraseña actual para cambiar el correo.')
      return
    }
    if (isReadOnlyTour) {
      updateUser({
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        correo: correo.trim().toLowerCase(),
      })
      navigate('/app/configuracion')
      return
    }
    setSaving(true)
    try {
      const account = await updateAccount({
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        email: correo.trim().toLowerCase(),
        ...(emailChangedAlGuardar ? { password } : {}),
      })
      updateUser({
        nombres: account.nombres,
        apellidos: account.apellidos,
        correo: account.email,
        telefono: account.telefono,
        pais: account.pais,
        ciudad: account.ciudad,
      })
      if (emailChangedAlGuardar && !account.email_verified) {
        await logout({ redirectTo: '/login' })
        return
      }
      navigate('/app/configuracion')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'No pudimos guardar los cambios.')
    } finally {
      setSaving(false)
    }
  }

  const nombreLimpio = nombres.trim()
  const apellidoLimpio = apellidos.trim()
  const correoLimpio = correo.trim().toLowerCase()
  const descripcionCuenta = user.role === 'EMPRESA'
    ? 'Actualiza tus datos personales y elige con qué empresa trabajas.'
    : 'Actualiza tus datos personales y de acceso a SAFE.'
  const emailChanged = correoLimpio !== user.correo.toLowerCase()
  const hayCambios = emailChanged || nombreLimpio !== user.nombres || apellidoLimpio !== user.apellidos
  const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)
  const formularioValido = nombreLimpio !== '' && apellidoLimpio !== '' && correoValido
  const iniciales = `${nombreLimpio.charAt(0)}${apellidoLimpio.charAt(0)}`.toUpperCase() || '?'

  return (
    <section className="flex flex-col gap-4.5 pb-4">
      <div>
        <Migas etiqueta="Configuración" actual="Editar cuenta" onVolver={handleCancelar} />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Editar cuenta</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">{descripcionCuenta}</p>
      </div>

      <div className={`grid grid-cols-1 gap-4.5 ${user.role === 'EMPRESA' ? 'lg:grid-cols-5' : ''}`}>
        <form
          className={`overflow-hidden rounded-xl border border-line bg-card ${user.role === 'EMPRESA' ? 'lg:col-span-3' : ''}`}
          aria-labelledby="cuenta-datos-titulo"
          onSubmit={(event) => {
            event.preventDefault()
            if (hayCambios && formularioValido && !saving) void handleGuardar()
          }}
        >
          <div className="flex items-center gap-4 border-b border-line bg-surface/50 px-5 py-4">
            <span
              aria-hidden="true"
              className="grid size-14 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-navy-500 to-navy-700 font-display text-[18px] font-bold text-white shadow-[var(--shadow-card)]"
            >
              {iniciales}
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="cuenta-datos-titulo" className="truncate text-[17px] font-bold text-ink-900">
                {`${nombreLimpio} ${apellidoLimpio}`.trim() || 'Tu nombre'}
              </h2>
              <p className="truncate text-[13px] text-ink-500">{correoLimpio || 'tu@correo.ec'}</p>
            </div>
            {hayCambios && (
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-amber-brand/15 px-2.5 py-1 text-[11.5px] font-semibold text-amber-deep sm:inline-flex dark:text-amber-brand">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-brand" />
                Cambios sin guardar
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4.5 p-5 sm:grid-cols-2">
            <div>
              <div className="flex items-center gap-1.5"><Label htmlFor="cuenta-nombres">Nombres</Label><AyudaConfiguracionEmpresa tema="Nombres" texto={AYUDA_CONFIGURACION.nombres} /></div>
              <Input
                id="cuenta-nombres"
                autoComplete="given-name"
                value={nombres}
                onChange={(e) => setNombres(e.target.value)}
                aria-invalid={nombreLimpio === ''}
                className="mt-1.5"
              />
              {nombreLimpio === '' && <p className="mt-1 text-[12px] font-semibold text-destructive">Escribe tus nombres.</p>}
            </div>
            <div>
              <div className="flex items-center gap-1.5"><Label htmlFor="cuenta-apellidos">Apellidos</Label><AyudaConfiguracionEmpresa tema="Apellidos" texto={AYUDA_CONFIGURACION.apellidos} /></div>
              <Input
                id="cuenta-apellidos"
                autoComplete="family-name"
                value={apellidos}
                onChange={(e) => setApellidos(e.target.value)}
                aria-invalid={apellidoLimpio === ''}
                className="mt-1.5"
              />
              {apellidoLimpio === '' && <p className="mt-1 text-[12px] font-semibold text-destructive">Escribe tus apellidos.</p>}
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center gap-1.5"><Label htmlFor="cuenta-correo">Correo electrónico</Label><AyudaConfiguracionEmpresa tema="Correo electrónico" texto={AYUDA_CONFIGURACION.correo} /></div>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500" aria-hidden="true" />
                <Input
                  id="cuenta-correo"
                  type="email"
                  autoComplete="email"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  aria-invalid={!correoValido}
                  className="pl-9"
                />
              </div>
              {!correoValido && <p className="mt-1 text-[12px] font-semibold text-destructive">Revisa el formato del correo.</p>}
            </div>

            {emailChanged && correoValido ? (
              <div className="rounded-xl border border-amber-brand/40 bg-amber-brand/10 p-4 sm:col-span-2">
                <p className="flex items-start gap-2 text-[13px] text-ink-900">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-deep dark:text-amber-brand" aria-hidden="true" />
                  <span>
                    Vas a cambiar tu correo a <strong className="break-all">{correoLimpio}</strong>. Si hay que verificarlo, cerraremos tu sesión para que lo confirmes.
                  </span>
                </p>
                <div className="mt-3 max-w-sm">
                  <div className="flex items-center gap-1.5"><Label htmlFor="cuenta-current-password">Tu contraseña actual</Label><AyudaConfiguracionEmpresa tema="Contraseña actual" texto={AYUDA_CONFIGURACION.contrasenaActual} /></div>
                  <Input
                    id="cuenta-current-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="mt-1.5"
                  />
                </div>
              </div>
            ) : null}
          </div>

          {saveError ? <p role="alert" className="px-5 pb-3 text-sm text-destructive">{saveError}</p> : null}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line px-5 py-4">
            <p className="mr-auto text-[12.5px] text-ink-500">{hayCambios ? 'Tienes cambios sin guardar.' : 'Sin cambios.'}</p>
            <Button type="button" variant="outline" onClick={handleCancelar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || !hayCambios || !formularioValido}>
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        </form>

        {user.role === 'EMPRESA' && (
          <Card as="section" className="flex flex-col p-5 lg:col-span-2 lg:self-start" aria-labelledby="cuenta-empresas-titulo">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="cuenta-empresas-titulo" className="text-[16px] font-semibold text-ink-900">Tus empresas</h2>
              <span className="text-[12.5px] text-ink-500">
                {empresas.length} {empresas.length === 1 ? 'empresa' : 'empresas'}
              </span>
            </div>
            <p className="mt-1 text-[13px] text-ink-700">Elige con cuál trabajas ahora.</p>
            <ul className="mt-3.5 flex flex-col gap-2">
              {empresas.map((empresa) => {
                const actual = empresa.id === empresaActiva.id
                return (
                  <li
                    key={empresa.id}
                    className={`flex items-center gap-3 rounded-xl border p-3 transition-colors ${
                      actual ? 'border-emerald-brand/40 bg-emerald-brand/8' : 'border-line hover:border-ink-500/40'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-navy-500 to-navy-700 text-[12.5px] font-bold text-white"
                    >
                      {empresa.iniciales}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold text-ink-900">{empresa.nombre}</p>
                      <p className="num truncate text-[12px] text-ink-500">RUC {empresa.ruc}</p>
                    </div>
                    {actual ? (
                      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-brand/15 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-deep dark:text-emerald-brand">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Empresa actual
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEmpresaActiva(empresa.id)}
                        className="min-h-9.5 shrink-0 rounded-lg border border-line bg-card px-3 text-[12.5px] font-semibold text-navy-700 hover:border-navy-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
                      >
                        Cambiar a esta empresa
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
            <button
              type="button"
              onClick={() => navigate('/app/empresa/registrar')}
              className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line text-[13.5px] font-semibold text-navy-600 transition-colors hover:border-navy-500 hover:bg-navy-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Registrar otra empresa
            </button>
          </Card>
        )}
      </div>
    </section>
  )
}
