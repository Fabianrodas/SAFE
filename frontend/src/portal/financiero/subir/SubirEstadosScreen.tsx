import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CircleCheck, Download, FileSpreadsheet, Upload, X } from 'lucide-react'
import {
  downloadFinancialImportTemplate, previewFinancialImport, saveFinancialImport,
  type FinancialImportOptions, type FinancialImportPreview, type FinancialImportResult,
} from '@/api/public'
import { Card } from '@/portal/components/Card'
import { Migas } from '@/portal/components/Migas'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatPeriodo, ultimoMesCerrado } from '../formato'
import { CuentasImportadas } from './CuentasImportadas'
import { MesesImportados } from './MesesImportados'
import { estadoDelMes, nombreRubro, valoresDelMes, type Valores } from './modelo'

const MAX_ARCHIVOS = 2
const MAX_MB = 2
const ACEPTA = '.xlsx,.csv,.txt'
const BOTON = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50'
const PRIMARIO = `${BOTON} bg-navy-600 text-white hover:bg-navy-700`
const SECUNDARIO = `${BOTON} border border-line bg-card text-ink-700 hover:bg-surface`

const mensaje = (error: unknown) => error instanceof Error ? error.message : 'No pudimos completar la carga. Inténtalo de nuevo.'
const contar = (n: number) => n === 1 ? '1 mes' : `${n} meses`

function Opcion({ nombre, etiqueta, detalle, marcada, onElegir }: {
  nombre: string; etiqueta: string; detalle: string; marcada: boolean; onElegir: () => void
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3.5 py-3 ${marcada ? 'border-navy-600 bg-navy-100/50' : 'border-line bg-card hover:bg-surface'}`}>
      <input type="radio" name={nombre} checked={marcada} onChange={onElegir} className="mt-0.5 size-4 accent-navy-600" />
      <span>
        <span className="block text-[13.5px] font-semibold text-ink-900">{etiqueta}</span>
        <span className="block text-[12.5px] text-ink-700">{detalle}</span>
      </span>
    </label>
  )
}

export function SubirEstadosScreen() {
  const navigate = useNavigate()
  const { empresaActiva } = usePortalData()
  const campoArchivo = useRef<HTMLInputElement>(null)
  const solicitud = useRef(0)
  const [archivos, setArchivos] = useState<File[]>([])
  const [opciones, setOpciones] = useState<FinancialImportOptions>({})
  const [vista, setVista] = useState<FinancialImportPreview | null>(null)
  const [ediciones, setEdiciones] = useState<Record<string, Valores>>({})
  const [elecciones, setElecciones] = useState<Record<string, boolean>>({})
  const [ponerCeros, setPonerCeros] = useState(false)
  const [leyendo, setLeyendo] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [resultado, setResultado] = useState<FinancialImportResult | null>(null)

  const leer = async (siguientes: File[], nuevas: FinancialImportOptions) => {
    const turno = ++solicitud.current
    setOpciones(nuevas)
    setLeyendo(true)
    setError('')
    try {
      const respuesta = await previewFinancialImport(empresaActiva.id, siguientes, nuevas)
      if (turno === solicitud.current) setVista(respuesta)
    } catch (causa) {
      if (turno === solicitud.current) setError(mensaje(causa))
    } finally {
      if (turno === solicitud.current) setLeyendo(false)
    }
  }

  const cambiarArchivos = (siguientes: File[]) => {
    solicitud.current += 1
    setArchivos(siguientes)
    setOpciones({})
    setVista(null)
    setEdiciones({})
    setElecciones({})
    setPonerCeros(false)
    setLeyendo(false)
    setError('')
  }

  const agregar = (lista: FileList | null) => {
    const nuevos = [...(lista ?? [])]
    if (campoArchivo.current) campoArchivo.current.value = ''
    if (nuevos.length === 0) return
    const todos = [...archivos, ...nuevos]
    if (todos.length > MAX_ARCHIVOS) return setError('Sube hasta 2 archivos: el balance general y el estado de pérdidas y ganancias.')
    const invalido = nuevos.find((archivo) => !/\.(xlsx|csv|txt)$/i.test(archivo.name))
    if (invalido) return setError(`«${invalido.name}» no se puede leer. Guárdalo en Excel como .xlsx o CSV.`)
    if (nuevos.some((archivo) => archivo.size > MAX_MB * 1024 * 1024)) return setError(`Cada archivo puede pesar hasta ${MAX_MB} MB.`)
    cambiarArchivos(todos)
  }

  const descargar = async () => {
    setError('')
    try {
      const enlace = document.createElement('a')
      const url = URL.createObjectURL(await downloadFinancialImportTemplate(empresaActiva.id))
      enlace.href = url
      enlace.download = 'safe-estados-financieros.xlsx'
      enlace.click()
      URL.revokeObjectURL(url)
    } catch (causa) {
      setError(mensaje(causa))
    }
  }

  const requeridos = useMemo(() => vista?.rubros ?? [], [vista])
  const pendientes = vista?.cuentas.filter((cuenta) => cuenta.concepto === null).length ?? 0
  const filas = useMemo(() => (vista?.meses ?? []).map((mes) => {
    const valores = valoresDelMes(mes, ediciones[mes.periodo] ?? {}, ponerCeros, requeridos)
    return { mes, valores, estado: estadoDelMes(mes, valores, requeridos, pendientes) }
  }), [vista, ediciones, ponerCeros, requeridos, pendientes])
  // Rubros que ningún archivo trae: se listan para aceptarlos en cero de forma expresa.
  const ausentes = useMemo(() => requeridos.filter((codigo) => vista?.meses.some((mes) => {
    const valor = { ...mes.valores_guardados, ...mes.valores, ...ediciones[mes.periodo] }[codigo]
    return valor === undefined || valor.trim() === ''
  })), [requeridos, vista, ediciones])

  const elegidos = new Set(filas
    .filter(({ mes, estado }) => !estado.bloqueado && (elecciones[mes.periodo] ?? mes.registro !== 'VIGENTE'))
    .map(({ mes }) => mes.periodo))
  const listos = filas.filter(({ mes, estado }) => elegidos.has(mes.periodo) && estado.listo).map(({ mes }) => mes.periodo)
  const faltaTipo = Boolean(vista?.tiene_resultados) && opciones.acumulado === undefined
  const faltaRespuesta = faltaTipo || (vista?.preguntas.length ?? 0) > 0
  const ocupado = leyendo || guardando

  const guardar = async (confirmar: string[]) => {
    if (!vista) return
    setGuardando(true)
    setError('')
    try {
      const nombres = new Map(vista.cuentas.map((cuenta) => [cuenta.clave, cuenta.nombre]))
      setResultado(await saveFinancialImport(empresaActiva.id, {
        meses: filas.filter(({ mes }) => elegidos.has(mes.periodo)).map(({ mes, valores }) => ({
          periodo: mes.periodo,
          // Los rubros en blanco no viajan: el borrador los deja pendientes.
          valores: Object.fromEntries(Object.entries(valores).filter(([, valor]) => valor.trim() !== '')),
        })),
        confirmar,
        asignaciones: Object.entries(opciones.asignaciones ?? {})
          .filter(([clave]) => nombres.has(clave))
          .map(([clave, concepto]) => ({ clave, concepto, nombre: nombres.get(clave)! })),
      }))
    } catch (causa) {
      setError(mensaje(causa))
    } finally {
      setGuardando(false)
    }
  }

  if (resultado) {
    const { confirmados, borradores } = resultado
    return (
      <section className="flex flex-col gap-5">
        <Card as="section" padding="lg" role="status" className="flex flex-col items-start gap-3">
          <CircleCheck className="size-8 text-emerald-deep dark:text-emerald-brand" aria-hidden="true" />
          <h1 className="text-[24px] font-bold leading-tight">Tus datos están guardados</h1>
          <p className="text-[14.5px] text-ink-700">
            {confirmados.length > 0 && `Confirmamos ${contar(confirmados.length)}. `}
            {borradores.length > 0 && `${contar(borradores.length)} ${borradores.length === 1 ? 'quedó' : 'quedaron'} en borrador para que ${borradores.length === 1 ? 'lo' : 'los'} termines de revisar.`}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={() => navigate('/app/financiero')} className={PRIMARIO}>Ver estados financieros</button>
            <button type="button" onClick={() => { cambiarArchivos([]); setResultado(null) }} className={SECUNDARIO}>Subir otro archivo</button>
          </div>
        </Card>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Migas etiqueta="Estados financieros" actual="Subir archivo" to="/app/financiero" />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Subir estados financieros</h1>
        <p className="mt-1.5 max-w-[70ch] text-[14.5px] text-ink-700">
          Sube tu balance general y tu estado de pérdidas y ganancias. Revisarás todo antes de guardar.
        </p>
      </div>

      <Card as="section" padding="lg" aria-labelledby="archivos-titulo">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="archivos-titulo" className="text-[16px] font-semibold text-ink-900">Tus archivos</h2>
            <p className="mt-1 text-[13px] text-ink-700">Excel (.xlsx), CSV o el TXT de la Superintendencia. Hasta 2 archivos de 2 MB y 24 meses.</p>
          </div>
          <button type="button" onClick={descargar} className={SECUNDARIO}>
            <Download className="size-4" aria-hidden="true" />
            Descargar plantilla
          </button>
        </div>

        <input ref={campoArchivo} id="archivos-financieros" type="file" accept={ACEPTA} multiple className="sr-only" tabIndex={-1} aria-label="Elegir archivos" onChange={(e) => agregar(e.target.files)} />
        {archivos.length < MAX_ARCHIVOS && (
          <button
            type="button"
            onClick={() => campoArchivo.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); agregar(e.dataTransfer.files) }}
            className="mt-4 flex w-full flex-col items-center gap-1.5 rounded-xl border border-dashed border-ink-500/50 bg-surface/50 px-4 py-7 text-center transition-colors hover:border-navy-500 hover:bg-surface"
          >
            <Upload className="size-6 text-navy-600" aria-hidden="true" />
            <span className="text-[14px] font-semibold text-ink-900">{archivos.length === 0 ? 'Elige tus archivos o arrástralos aquí' : 'Agregar el otro archivo'}</span>
          </button>
        )}
        {archivos.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {archivos.map((archivo, i) => (
              <li key={`${archivo.name}-${i}`} className="flex items-center gap-2.5 rounded-lg border border-line px-3 py-2">
                <FileSpreadsheet className="size-4.5 shrink-0 text-navy-600" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink-900">{archivo.name}</span>
                <button type="button" disabled={guardando} aria-label={`Quitar ${archivo.name}`} onClick={() => cambiarArchivos(archivos.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-md text-ink-500 hover:bg-surface">
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {archivos.length > 0 && !vista && (
          <button type="button" disabled={ocupado} onClick={() => void leer(archivos, {})} className={`${PRIMARIO} mt-4`}>
            {leyendo ? 'Leyendo…' : archivos.length === 1 ? 'Leer archivo' : 'Leer archivos'}
          </button>
        )}
      </Card>

      {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-[13.5px] text-ink-900">{error}</p>}

      {vista && (
        <div className={`flex flex-col gap-5 ${leyendo ? 'opacity-60' : ''}`} aria-busy={leyendo}>
          {(vista.tiene_resultados || vista.preguntas.length > 0 || opciones.periodo || opciones.decimal) && (
            <Card as="section" padding="lg" aria-labelledby="preguntas-titulo" className={faltaRespuesta ? 'border-amber-brand/60' : undefined}>
              <h2 id="preguntas-titulo" className="text-[16px] font-semibold text-ink-900">Antes de seguir, confirma esto</h2>
              <div className="mt-3 flex flex-col gap-4">
                {(vista.preguntas.includes('PERIODO') || opciones.periodo) && (
                  <label className="flex max-w-xs flex-col gap-1.5 text-[13.5px] font-semibold text-ink-900">
                    ¿De qué mes es la información?
                    <input
                      type="month"
                      max={ultimoMesCerrado().slice(0, 7)}
                      value={opciones.periodo?.slice(0, 7) ?? ''}
                      onChange={(e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) void leer(archivos, { ...opciones, periodo: `${e.target.value}-01` }) }}
                      className="min-h-11 rounded-md border border-line bg-card px-2.5 text-[14px] font-normal"
                    />
                  </label>
                )}
                {(vista.preguntas.includes('DECIMAL') || opciones.decimal) && (
                  <fieldset>
                    <legend className="text-[13.5px] font-semibold text-ink-900">¿Cómo se lee «1.234» en tu archivo?</legend>
                    <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Opcion nombre="decimal" etiqueta="Mil doscientos treinta y cuatro" detalle="El punto separa los miles." marcada={opciones.decimal === ','} onElegir={() => void leer(archivos, { ...opciones, decimal: ',' })} />
                      <Opcion nombre="decimal" etiqueta="Uno con 234 milésimas" detalle="El punto separa los decimales." marcada={opciones.decimal === '.'} onElegir={() => void leer(archivos, { ...opciones, decimal: '.' })} />
                    </div>
                  </fieldset>
                )}
                {vista.tiene_resultados && (
                  <fieldset>
                    <legend className="text-[13.5px] font-semibold text-ink-900">Tu estado de pérdidas y ganancias muestra…</legend>
                    {vista.parece_acumulado && <p className="mt-1 text-[12.5px] text-amber-deep dark:text-amber-brand">El título de tu archivo habla de un periodo desde enero: parece acumulado.</p>}
                    <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Opcion nombre="acumulado" etiqueta="Solo lo del mes" detalle="Cada columna tiene las ventas y gastos de ese mes." marcada={opciones.acumulado === false} onElegir={() => void leer(archivos, { ...opciones, acumulado: false })} />
                      <Opcion nombre="acumulado" etiqueta="Lo acumulado desde enero" detalle="Restamos los meses anteriores para obtener cada mes." marcada={opciones.acumulado === true} onElegir={() => void leer(archivos, { ...opciones, acumulado: true })} />
                    </div>
                  </fieldset>
                )}
              </div>
            </Card>
          )}

          {(vista.advertencias.length > 0 || vista.inventarios_en_otros) && (
            <section aria-label="Avisos del archivo" className="rounded-xl border border-amber-brand/40 bg-amber-brand/10 px-4 py-3.5 text-[13px] text-ink-900">
              <ul className="flex flex-col gap-1">
                {vista.advertencias.map((texto) => <li key={texto}>{texto}</li>)}
                {vista.inventarios_en_otros && <li>Tu sector no usa el rubro Inventarios; sumamos ese saldo a Otros activos corrientes.</li>}
              </ul>
            </section>
          )}

          {!faltaRespuesta && vista.cuentas.length > 0 && (
            <>
              <CuentasImportadas cuentas={vista.cuentas} onAsignar={(clave, concepto) => void leer(archivos, { ...opciones, asignaciones: { ...opciones.asignaciones, [clave]: concepto } })} />

              {ausentes.length > 0 && (
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-card p-4">
                  <input type="checkbox" checked={ponerCeros} onChange={(e) => setPonerCeros(e.target.checked)} className="mt-0.5 size-4.5 accent-navy-600" />
                  <span className="text-[13.5px] text-ink-900">
                    <span className="font-semibold">Poner en 0 los rubros que no vienen en el archivo</span>
                    <span className="mt-0.5 block text-ink-700">{ausentes.map(nombreRubro).join(', ')}.</span>
                  </span>
                </label>
              )}

              <MesesImportados
                key={filas.map(({ mes }) => mes.periodo).join()}
                filas={filas}
                requeridos={requeridos}
                elegidos={elegidos}
                onElegir={(periodo, elegido) => setElecciones((actual) => ({ ...actual, [periodo]: elegido }))}
                onEditar={(periodo, codigo, valor) => setEdiciones((actual) => ({ ...actual, [periodo]: { ...actual[periodo], [codigo]: valor } }))}
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button type="button" disabled={ocupado || listos.length === 0} onClick={() => void guardar(listos)} className={PRIMARIO}>
                  {guardando ? 'Guardando…' : `Guardar y confirmar ${contar(listos.length)} ${listos.length === 1 ? 'listo' : 'listos'}`}
                </button>
                <button type="button" disabled={ocupado || elegidos.size === 0} onClick={() => void guardar([])} className={SECUNDARIO}>
                  Guardar {contar(elegidos.size)} como borrador
                </button>
                {listos.length > 0 && elegidos.size > listos.length && (
                  <p className="text-[13px] text-ink-700">
                    Si confirmas, {filas.filter(({ mes }) => elegidos.has(mes.periodo) && !listos.includes(mes.periodo)).map(({ mes }) => formatPeriodo(mes.periodo)).join(', ')} {elegidos.size - listos.length === 1 ? 'quedará' : 'quedarán'} en borrador.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}
