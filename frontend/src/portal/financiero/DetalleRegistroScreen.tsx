import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getCompanyFinancialRecord } from '@/api/public'
import { usePortalData } from '@/portal/PortalDataContext'
import { Card } from '@/portal/components/Card'
import type { FactorIndicador, RegistroFinanciero } from '@/portal/types'
import {
  activoCorriente,
  activoNoCorriente,
  activoTotal,
  calcularDiagnostico,
  calcularIndicadores,
  pasivoCorriente,
  pasivoNoCorriente,
  patrimonio,
  pasivoTotal,
  utilidadNeta,
} from './calculo'
import { StackedBar100 } from '@/portal/viz'
import { SemaforoChip } from '@/portal/viz/charts/SemaforoChip'
import { formatPeriodo, formatUSD } from './formato'
import { PASOS_CAMPOS, registroDesdeBorrador } from './wizard-steps'

const FACTOR_LABEL: Record<FactorIndicador, string> = {
  LIQUIDEZ: 'Liquidez',
  SOLVENCIA: 'Solvencia',
  GESTION: 'Gestión',
  RENTABILIDAD: 'Rentabilidad',
}

const RATIOS_DESTACADOS = ['LIQ_01', 'SOL_01', 'REN_04', 'REN_08']

const GRUPOS_BLOQUE: { titulo: string; pasos: (2 | 3 | 4 | 5 | 6 | 7 | 8 | 9)[] }[] = [
  { titulo: 'Activo', pasos: [2] },
  { titulo: 'Pasivo', pasos: [3] },
  { titulo: 'Patrimonio', pasos: [4] },
  { titulo: 'Ingresos y costos', pasos: [5, 6] },
  { titulo: 'Gastos', pasos: [7] },
  { titulo: 'Flujo de efectivo', pasos: [8] },
  { titulo: 'Complementario', pasos: [9] },
]

export function DetalleRegistroScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { empresaActiva, registrosFinancieros, companyContextLoading, companyContextUnavailable } = usePortalData()

  const registros = registrosFinancieros[empresaActiva.id] ?? []
  const local = registros.find((r) => r.id === id)
  const [remoto, setRemoto] = useState<RegistroFinanciero | null>(null)
  const [error, setError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const registro = local ?? (remoto?.id === id ? remoto : undefined)

  useEffect(() => {
    if (!id || companyContextLoading || companyContextUnavailable || local) return
    let cancelled = false
    getCompanyFinancialRecord(empresaActiva.id, id)
      .then((response) => {
        if (!cancelled) setRemoto(registroDesdeBorrador(response))
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => { cancelled = true }
  }, [id, empresaActiva.id, local, retryCount, companyContextLoading, companyContextUnavailable])

  if (companyContextLoading) {
    return <p role="status" className="py-6 text-sm text-ink-500">Verificando empresa activa…</p>
  }

  if (companyContextUnavailable) {
    return (
      <section role="alert" className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Registro financiero</h1>
        <p className="text-[14px] text-destructive">No pudimos verificar tu empresa activa. Vuelve a intentarlo desde Estados financieros.</p>
        <button
          type="button"
          onClick={() => navigate('/app/financiero')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Estados financieros
        </button>
      </section>
    )
  }

  if (!registro && id && !error) {
    return <p role="status" className="py-6 text-sm text-ink-500">Cargando registro financiero…</p>
  }

  if (!registro && error) {
    return (
      <section role="alert" className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Registro financiero</h1>
        <p className="text-[14px] text-destructive">No pudimos cargar este registro. Comprueba tu conexión e intenta de nuevo.</p>
        <button
          type="button"
          onClick={() => { setError(false); setRetryCount((attempt) => attempt + 1) }}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Reintentar
        </button>
        <button
          type="button"
          onClick={() => navigate('/app/financiero')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Estados financieros
        </button>
      </section>
    )
  }

  if (!registro) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Registro financiero</h1>
        <p className="text-[14px] text-ink-700">No se encontró ese registro financiero.</p>
        <button
          type="button"
          onClick={() => navigate('/app/financiero')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Estados financieros
        </button>
      </section>
    )
  }

  const indicadores = calcularIndicadores(registro)
  const diagnostico = calcularDiagnostico(registro)
  const otrasVersiones = registros
    .filter((r) => r.periodo === registro.periodo && r.id !== registro.id)
    .sort((a, b) => b.version - a.version)

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <button
            type="button"
            onClick={() => navigate('/app/financiero')}
            className="flex items-center gap-1.5 text-[13px] font-semibold text-navy-500"
          >
            ← Estados financieros
          </button>
          <h1 className="mt-1.5 text-[28px] font-bold leading-tight">{formatPeriodo(registro.periodo)}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-navy-100 px-2.5 py-1 text-[11.5px] font-semibold text-navy-700">
              {registro.estado}
            </span>
            <span className="text-[13px] text-ink-500">v{registro.version} · solo lectura</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {registro.estado === 'BORRADOR' && (
            <button
              type="button"
              onClick={() => navigate(`/app/financiero/${registro.id}/editar`)}
              className="min-h-11 rounded-lg bg-navy-600 px-4 text-[13.5px] font-semibold text-white"
            >
              Continuar carga
            </button>
          )}
        </div>
      </div>

      <Card as="section" padding="lg" aria-labelledby="composicion-titulo">
        <h2 id="composicion-titulo" className="text-[16px] font-semibold">Composición del balance</h2>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <StackedBar100
            titulo="Activos"
            segmentos={[
              { id: 'corriente', etiqueta: 'Activo corriente', valor: activoCorriente(registro) },
              { id: 'no-corriente', etiqueta: 'Activo no corriente', valor: activoNoCorriente(registro) },
            ]}
          />
          <StackedBar100
            titulo="Cómo se financian"
            segmentos={[
              { id: 'pasivo-corriente', etiqueta: 'Pasivo corriente', valor: pasivoCorriente(registro) },
              { id: 'pasivo-no-corriente', etiqueta: 'Pasivo no corriente', valor: pasivoNoCorriente(registro) },
              { id: 'patrimonio', etiqueta: 'Patrimonio', valor: patrimonio(registro) },
            ]}
          />
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-line/70 pt-4 lg:grid-cols-4">
          {RATIOS_DESTACADOS.map((codigo) => indicadores.find((i) => i.codigo === codigo)).filter((i) => i !== undefined).map((i) => (
            <div key={i.codigo} className="flex flex-col gap-1">
              <dt className="text-[12px] text-ink-500">{i.nombre}</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="num font-display text-[20px] font-semibold text-ink-900">{i.valorFormateado}</span>
                <SemaforoChip semaforo={i.semaforo} />
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      {GRUPOS_BLOQUE.map((grupo) => (
        <Card as="section" key={grupo.titulo} padding="lg">
          <h2 className="text-[16px] font-semibold">{grupo.titulo}</h2>
          <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {grupo.pasos.flatMap((paso) => PASOS_CAMPOS[paso]).map((campo) => (
              <div key={campo.key} className="flex items-center justify-between gap-3 border-b border-line/70 pb-2">
                <dt className="text-[12.5px] text-ink-500">{campo.label}</dt>
                <dd className="num text-[13.5px] font-semibold">{formatUSD(registro[campo.key] as number)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold">Indicadores calculados</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-ink-500">
                <th scope="col" className="px-2 py-2 text-[11px] font-semibold uppercase">Código</th>
                <th scope="col" className="px-2 py-2 text-[11px] font-semibold uppercase">Indicador</th>
                <th scope="col" className="px-2 py-2 text-[11px] font-semibold uppercase">Factor</th>
                <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Valor</th>
                <th scope="col" className="px-2 py-2 text-right text-[11px] font-semibold uppercase">Semáforo</th>
              </tr>
            </thead>
            <tbody>
              {indicadores.map((i) => (
                <tr key={i.codigo} className="border-t border-line/70">
                  <td className="px-2 py-2 font-mono text-[11.5px] text-ink-500">{i.codigo}</td>
                  <td className="px-2 py-2 font-medium">{i.nombre}</td>
                  <td className="px-2 py-2 text-ink-700">{FACTOR_LABEL[i.factor]}</td>
                  <td className="num px-2 py-2 text-right font-semibold">{i.valorFormateado}</td>
                  <td className="px-2 py-2 text-right">
                    <SemaforoChip semaforo={i.semaforo} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card as="section" padding="lg">
          <h2 className="text-[16px] font-semibold">Diagnóstico</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {diagnostico.map((linea) => (
              <li key={linea} className="text-[13.5px] leading-relaxed text-ink-700">
                {linea}
              </li>
            ))}
          </ul>
          <dl className="mt-4 grid grid-cols-1 gap-2 border-t border-line/70 pt-3 sm:grid-cols-3">
            <div>
              <dt className="text-[11.5px] text-ink-500">Activo total</dt>
              <dd className="num text-[13.5px] font-semibold">{formatUSD(activoTotal(registro))}</dd>
            </div>
            <div>
              <dt className="text-[11.5px] text-ink-500">Pasivo + patrimonio</dt>
              <dd className="num text-[13.5px] font-semibold">{formatUSD(pasivoTotal(registro) + patrimonio(registro))}</dd>
            </div>
            <div>
              <dt className="text-[11.5px] text-ink-500">Utilidad neta</dt>
              <dd className="num text-[13.5px] font-semibold">{formatUSD(utilidadNeta(registro))}</dd>
            </div>
          </dl>
        </Card>
        <Card as="section" padding="lg">
          <h2 className="text-[16px] font-semibold">Historial de versiones</h2>
          {otrasVersiones.length === 0 ? (
            <p className="mt-3 text-[13px] text-ink-500">No hay otras versiones para este periodo.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2.5">
              {otrasVersiones.map((v) => (
                <li key={v.id} className="rounded-lg border border-line/70 bg-surface p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-[13.5px]">v{v.version}</strong>
                    <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-ink-700">
                      {v.estado}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/app/financiero/${v.id}`)}
                      className="ml-auto text-[12.5px] font-semibold text-navy-500"
                    >
                      Ver
                    </button>
                  </div>
                  {v.observaciones && (
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-700">{v.observaciones}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </section>
  )
}
