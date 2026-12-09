import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiRequestError } from '@/api/client'
import { getCompanySimulation, type CompanySimulation } from '@/api/simulations'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatFecha } from '@/portal/obligaciones/formato'
import { ResultadosSimulacion } from './ResultadosSimulacion'

type Estado =
  | { tipo: 'lista'; simulacion: CompanySimulation }
  | { tipo: 'no-encontrada' }
  | { tipo: 'error' }

export function DetalleSimulacionScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { empresaActiva, companyContextLoading, companyContextUnavailable } = usePortalData()
  const [carga, setCarga] = useState<{ clave: string; resultado: Estado } | null>(null)
  const [intento, setIntento] = useState(0)
  const clave = JSON.stringify([empresaActiva.id, id, intento])
  const estado = !id
    ? { tipo: 'no-encontrada' as const }
    : carga?.clave === clave
      ? carga.resultado
      : { tipo: 'cargando' as const }

  useEffect(() => {
    if (!id || companyContextLoading || companyContextUnavailable) return
    let vigente = true
    getCompanySimulation(empresaActiva.id, id)
      .then((simulacion) => { if (vigente) setCarga({ clave, resultado: { tipo: 'lista', simulacion } }) })
      .catch((error: unknown) => {
        if (!vigente) return
        setCarga({
          clave,
          resultado: error instanceof ApiRequestError && (error.status === 404 || error.status === 422)
            ? { tipo: 'no-encontrada' }
            : { tipo: 'error' },
        })
      })
    return () => { vigente = false }
  }, [clave, empresaActiva.id, id, companyContextLoading, companyContextUnavailable])

  const volver = (
    <button
      type="button"
      onClick={() => navigate('/app/simulador')}
      className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
    >
      Volver al Simulador
    </button>
  )

  if (estado.tipo !== 'lista') {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-[28px] font-bold leading-tight">Simulación</h1>
        {estado.tipo === 'cargando' && <p role="status" className="text-sm text-ink-600">Cargando simulación…</p>}
        {estado.tipo === 'no-encontrada' && <p className="text-[14px] text-ink-700">No se encontró esa simulación.</p>}
        {estado.tipo === 'error' && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
            <span>No pudimos cargar la simulación.</span>
            <button
              type="button"
              onClick={() => setIntento((n) => n + 1)}
              className="min-h-10 rounded-lg border border-line bg-card px-3 font-semibold text-navy-700"
            >
              Reintentar
            </button>
          </div>
        )}
        {volver}
      </section>
    )
  }

  const { simulacion } = estado
  return (
    <section className="flex flex-col gap-4.5">
      <div>
        <span className="rounded-full bg-navy-100 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-navy-700">
          {simulacion.categoria_escenario}
        </span>
        <h1 className="mt-1.5 text-[26px] font-bold leading-tight">{simulacion.nombre_escenario}</h1>
        <p className="mt-1 text-[13px] text-ink-500">
          {formatFecha(simulacion.created_at.slice(0, 10))} · {empresaActiva.nombre}
        </p>
      </div>
      <ResultadosSimulacion
        simulacion={simulacion}
        onVolver={() => navigate('/app/simulador')}
        textoVolver="Volver al Simulador"
      />
    </section>
  )
}
