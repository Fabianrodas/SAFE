import {
  ChevronLeft,
  Clock,
  Send,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Button } from '@/components/ui/button'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { usePortalData } from '@/portal/PortalDataContext'
import {
  ApiRequestError,
  createMarketplaceCheckoutIntent,
  createMarketplaceReservation,
  getMarketplaceAvailability,
  getMarketplacePaymentStatus,
  simulateMarketplacePaymentEvent,
  type MarketplaceAvailabilityResponse,
  type MarketplacePaymentEventType,
  type MarketplacePaymentStatusResponse,
  type MarketplaceReservationResponse,
} from '@/api/public'
import { formatUSD } from '@/portal/financiero/formato'
import type {
  ColaboradorMarketplace,
  ServicioProfesional,
} from '@/portal/types'
import {
  nombreCompleto,
  obtenerIniciales,
} from './calculo'
import type { PasoReserva } from './reserva/tipos'
import { ResumenSolicitud } from './reserva/ResumenSolicitud'
import { ProgresoReserva } from './reserva/ProgresoReserva'
import { PasoServicio } from './reserva/PasoServicio'
import { PasoAgenda } from './reserva/PasoAgenda'
import { PasoConfirmar } from './reserva/PasoConfirmar'
import { ReservaExito } from './reserva/ReservaExito'
import { AYUDA_MARKETPLACE } from './ayudas-campos'

type ReservaModalProps = {
  abierto: boolean
  profesional: ColaboradorMarketplace
  servicios: ServicioProfesional[]
  onCerrar: () => void
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function ReservaModal({ abierto, profesional, servicios, onCerrar }: ReservaModalProps) {
  const { empresaActiva, empresaActivaId } = usePortalData()
  const colaborador = profesional
  const colaboradorId = profesional.id

  const [paso, setPaso] = useState<PasoReserva>(1)
  const [servicioId, setServicioId] = useState('')
  const [fechaSeleccionada, setFechaSeleccionada] = useState('')
  const [horaSeleccionada, setHoraSeleccionada] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [intentoPasoDos, setIntentoPasoDos] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState('')
  const [solicitudCreada, setSolicitudCreada] = useState<MarketplaceReservationResponse | null>(null)
  const [estadoPago, setEstadoPago] = useState<MarketplacePaymentStatusResponse | null>(null)
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [clavePago, setClavePago] = useState(() => crypto.randomUUID())
  const [empresaOrigenNombre, setEmpresaOrigenNombre] = useState('')
  const [availabilityResponse, setAvailabilityResponse] = useState<{
    clave: string
    datos?: MarketplaceAvailabilityResponse
    error: boolean
  } | null>(null)
  const [reintentoDisponibilidad, setReintentoDisponibilidad] = useState(0)
  const [versionSeleccionServicio, setVersionSeleccionServicio] = useState(0)

  const dialogRef = useRef<HTMLDivElement>(null)
  const dialogTitleRef = useRef<HTMLHeadingElement>(null)
  const pasoTitleRef = useRef<HTMLHeadingElement>(null)
  const fechaGroupRef = useRef<HTMLDivElement>(null)
  const horaGroupRef = useRef<HTMLDivElement>(null)
  const descripcionRef = useRef<HTMLTextAreaElement>(null)
  const pasoAnteriorRef = useRef<PasoReserva | null>(null)
  const empresaAlAbrirRef = useRef<string | null>(null)
  const enviandoRef = useRef(false)
  const onCerrarRef = useRef(onCerrar)

  useEffect(() => {
    onCerrarRef.current = onCerrar
  }, [onCerrar])

  const reiniciarDraft = useCallback(() => {
    setPaso(1)
    setServicioId(servicios[0]?.id ?? '')
    setFechaSeleccionada('')
    setHoraSeleccionada('')
    setDescripcion('')
    setIntentoPasoDos(false)
    setEnviando(false)
    setErrorEnvio('')
    setSolicitudCreada(null)
    setEstadoPago(null)
    setIdempotencyKey(crypto.randomUUID())
    setClavePago(crypto.randomUUID())
    setEmpresaOrigenNombre('')
    enviandoRef.current = false
    pasoAnteriorRef.current = null
  }, [servicios])

  const cerrar = useCallback(() => {
    reiniciarDraft()
    empresaAlAbrirRef.current = null
    onCerrarRef.current()
  }, [reiniciarDraft])

  useEffect(() => {
    if (!abierto) return
    reiniciarDraft()
    empresaAlAbrirRef.current = empresaActivaId
  }, [abierto, colaboradorId, reiniciarDraft])

  useEffect(() => {
    if (
      abierto &&
      empresaAlAbrirRef.current !== null &&
      empresaAlAbrirRef.current !== empresaActivaId
    ) {
      cerrar()
    }
  }, [abierto, cerrar, empresaActivaId])

  const servicioSeleccionado = useMemo(
    () => servicios.find((servicio) => servicio.id === servicioId),
    [servicioId, servicios],
  )

  const claveDisponibilidad = JSON.stringify([
    abierto,
    colaboradorId,
    servicioId,
    versionSeleccionServicio,
    reintentoDisponibilidad,
  ])
  useEffect(() => {
    if (!abierto || !servicioId) return
    let vigente = true
    void getMarketplaceAvailability(colaboradorId, { serviceId: servicioId, dias: 30 })
      .then((result) => {
        if (vigente) setAvailabilityResponse({ clave: claveDisponibilidad, datos: result, error: false })
      })
      .catch(() => {
        if (vigente) setAvailabilityResponse({ clave: claveDisponibilidad, error: true })
      })
    return () => { vigente = false }
  }, [abierto, claveDisponibilidad, colaboradorId, servicioId])

  const respuestaDisponibilidad = availabilityResponse?.clave === claveDisponibilidad
    ? availabilityResponse
    : null
  const availability = respuestaDisponibilidad?.datos ?? null
  const cargandoDisponibilidad = Boolean(abierto && servicioId && !respuestaDisponibilidad)
  const errorDisponibilidad = respuestaDisponibilidad?.error ?? false

  const fechasDisponibles = useMemo(() => {
    return availability?.dias
      .filter((dia) => dia.slots.some((slot) => !slot.ocupado))
      .map((dia) => dia.fecha) ?? []
  }, [availability])

  useEffect(() => {
    if (!abierto || !servicioSeleccionado) return
    setFechaSeleccionada(fechasDisponibles[0] ?? '')
    setHoraSeleccionada('')
  }, [abierto, fechasDisponibles, servicioSeleccionado])

  const slots = useMemo(() => {
    const dia = availability?.dias.find((item) => item.fecha === fechaSeleccionada)
    return dia?.slots.map((slot) => ({
      horaInicio: slot.hora_inicio.slice(0, 5),
      horaFin: slot.hora_fin.slice(0, 5),
      ocupado: slot.ocupado,
    })) ?? []
  }, [availability, fechaSeleccionada])

  const slotSeleccionado = useMemo(
    () => slots.find((slot) => slot.horaInicio === horaSeleccionada && !slot.ocupado),
    [horaSeleccionada, slots],
  )

  useEffect(() => {
    const requestId = solicitudCreada?.id
    if (!abierto || paso !== 'PAGO' || !requestId) return

    let vigente = true
    let temporizador: number | undefined
    const consultarEstado = async () => {
      try {
        const estado = await getMarketplacePaymentStatus(requestId)
        if (!vigente) return
        setEstadoPago(estado)
        if (estado.solicitud_estado === 'ENVIADA') {
          setPaso('EXITO')
          return
        }
        // Solo se sigue consultando mientras el pago puede cambiar: en caducada, cancelada,
        // rechazada o reembolsada ya no hay nada que esperar.
        const enCurso = estado.solicitud_estado === 'PENDIENTE_PAGO' || estado.solicitud_estado === 'PAGADA'
        if (!enCurso || estado.pago?.estado === 'RECHAZADO' || estado.pago?.estado === 'REEMBOLSADO') return
        temporizador = window.setTimeout(() => void consultarEstado(), 2500)
      } catch {
        if (vigente) temporizador = window.setTimeout(() => void consultarEstado(), 5000)
      }
    }
    void consultarEstado()

    return () => {
      vigente = false
      if (temporizador !== undefined) window.clearTimeout(temporizador)
    }
  }, [abierto, paso, solicitudCreada?.id, estadoPago?.pago?.id])

  useEffect(() => {
    if (!abierto) return

    const focoAnterior = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const frame = window.requestAnimationFrame(() => dialogTitleRef.current?.focus())

    const manejarTeclado = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cerrar()
        return
      }
      if (event.key !== 'Tab') return

      const dialog = dialogRef.current
      if (!dialog) return

      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter(
        (elemento) =>
          !elemento.hasAttribute('disabled') &&
          elemento.getAttribute('aria-hidden') !== 'true',
      )

      if (focusables.length === 0) {
        event.preventDefault()
        dialogTitleRef.current?.focus()
        return
      }

      const primero = focusables[0]
      const ultimo = focusables[focusables.length - 1]
      const activo = document.activeElement

      if (
        event.shiftKey &&
        (activo === primero || activo === dialogTitleRef.current || !dialog.contains(activo))
      ) {
        event.preventDefault()
        ultimo.focus()
      } else if (!event.shiftKey && (activo === ultimo || !dialog.contains(activo))) {
        event.preventDefault()
        primero.focus()
      }
    }

    document.addEventListener('keydown', manejarTeclado)

    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('keydown', manejarTeclado)
      document.body.style.overflow = overflowAnterior
      if (focoAnterior?.isConnected) focoAnterior.focus()
    }
  }, [abierto, cerrar])

  useEffect(() => {
    if (!abierto) {
      pasoAnteriorRef.current = null
      return
    }
    if (pasoAnteriorRef.current === null) {
      pasoAnteriorRef.current = paso
      return
    }
    if (pasoAnteriorRef.current !== paso) {
      const frame = window.requestAnimationFrame(() => pasoTitleRef.current?.focus())
      pasoAnteriorRef.current = paso
      return () => window.cancelAnimationFrame(frame)
    }
    pasoAnteriorRef.current = paso
  }, [abierto, paso])

  if (!abierto) return null

  const descripcionLimpia = descripcion.trim()
  const errorFecha = intentoPasoDos && !fechaSeleccionada
  const errorHora = intentoPasoDos && !slotSeleccionado
  const errorDescripcion = intentoPasoDos && !descripcionLimpia
  const servicioResumen = servicioSeleccionado && solicitudCreada
    ? {
        ...servicioSeleccionado,
        nombre: solicitudCreada.nombre_servicio,
        descripcion: solicitudCreada.descripcion_servicio ?? servicioSeleccionado.descripcion,
        duracionEstimadaMinutos: solicitudCreada.duracion_estimada_minutos,
        tarifaReferencial: Number(solicitudCreada.monto_cotizado),
        modalidad: solicitudCreada.modalidad,
      }
    : servicioSeleccionado
  const pagoMarketplace = estadoPago?.pago ?? null
  const retencionVencida = Boolean(estadoPago && !estadoPago.hold_vigente)
  const pagoDevueltoPorRetencion = pagoMarketplace?.estado === 'REEMBOLSADO' && retencionVencida
  const puedeReintentarPago = Boolean(
    solicitudCreada && !retencionVencida &&
    (!pagoMarketplace || pagoMarketplace.estado === 'RECHAZADO'),
  )

  const seleccionarServicio = (id: string) => {
    if (id === servicioId) return
    setServicioId(id)
    setFechaSeleccionada('')
    setHoraSeleccionada('')
    setVersionSeleccionServicio((version) => version + 1)
    setIntentoPasoDos(false)
    setErrorEnvio('')
    setIdempotencyKey(crypto.randomUUID())
    setClavePago(crypto.randomUUID())
  }

  const seleccionarFecha = (fecha: string) => {
    setFechaSeleccionada(fecha)
    setHoraSeleccionada('')
    setErrorEnvio('')
    setIdempotencyKey(crypto.randomUUID())
    setClavePago(crypto.randomUUID())
  }

  const seleccionarHora = (hora: string) => {
    setHoraSeleccionada(hora)
    setErrorEnvio('')
    setIdempotencyKey(crypto.randomUUID())
    setClavePago(crypto.randomUUID())
  }

  const cambiarDescripcion = (valor: string) => {
    setDescripcion(valor)
    setIdempotencyKey(crypto.randomUUID())
    setClavePago(crypto.randomUUID())
  }

  const continuarDesdeAgenda = () => {
    setIntentoPasoDos(true)

    if (!fechaSeleccionada) {
      fechaGroupRef.current?.focus()
      return
    }
    if (!slotSeleccionado) {
      horaGroupRef.current?.focus()
      return
    }
    if (!descripcionLimpia) {
      descripcionRef.current?.focus()
      return
    }

    setIntentoPasoDos(false)
    setPaso(3)
  }

  const enviar = async () => {
    if (
      enviandoRef.current ||
      !servicioSeleccionado ||
      !slotSeleccionado ||
      !fechaSeleccionada ||
      !descripcionLimpia
    ) {
      return
    }

    enviandoRef.current = true
    setEnviando(true)
    setErrorEnvio('')

    let reservaActual = solicitudCreada
    try {
      if (!reservaActual) {
        reservaActual = await createMarketplaceReservation(
          colaborador.id,
          {
            servicio_id: servicioSeleccionado.id,
            fecha_preferida: fechaSeleccionada,
            hora_preferida: slotSeleccionado.horaInicio,
            descripcion: descripcionLimpia,
          },
          idempotencyKey,
        )
        setSolicitudCreada(reservaActual)
        setEmpresaOrigenNombre(empresaActiva.nombre)
      }
      if (reservaActual.estado === 'ENVIADA') {
        setPaso('EXITO')
        return
      }
      setPaso('PAGO')
      const pago = await createMarketplaceCheckoutIntent(reservaActual.id, clavePago)
      setEstadoPago(pago)
      if (pago.solicitud_estado === 'ENVIADA') setPaso('EXITO')
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'MARKETPLACE_SLOT_UNAVAILABLE') {
        setPaso(2)
        setHoraSeleccionada('')
        setReintentoDisponibilidad((version) => version + 1)
        setErrorEnvio('Ese horario acaba de ocuparse. Elige otro horario disponible.')
      } else if (error instanceof ApiRequestError) {
        setErrorEnvio(error.message)
        if (reservaActual) {
          setSolicitudCreada(reservaActual)
          setEmpresaOrigenNombre(empresaActiva.nombre)
          setPaso('PAGO')
        }
      } else {
        setErrorEnvio('No pudimos enviar la solicitud. Intenta nuevamente.')
        if (reservaActual) setPaso('PAGO')
      }
    } finally {
      enviandoRef.current = false
      setEnviando(false)
    }
  }

  const reintentarPago = async () => {
    if (enviandoRef.current || !solicitudCreada) return
    enviandoRef.current = true
    setEnviando(true)
    setErrorEnvio('')
    const key = estadoPago?.pago?.estado === 'RECHAZADO' ? crypto.randomUUID() : clavePago
    if (key !== clavePago) setClavePago(key)
    try {
      const pago = await createMarketplaceCheckoutIntent(solicitudCreada.id, key)
      setEstadoPago(pago)
      if (pago.solicitud_estado === 'ENVIADA') setPaso('EXITO')
    } catch (error) {
      setErrorEnvio(error instanceof ApiRequestError
        ? error.message
        : 'No pudimos iniciar el pago. Intenta nuevamente.')
      try {
        setEstadoPago(await getMarketplacePaymentStatus(solicitudCreada.id))
      } catch {
        // Keep the recoverable checkout error visible if status refresh is unavailable.
      }
    } finally {
      enviandoRef.current = false
      setEnviando(false)
    }
  }

  const simularResultadoPago = async (type: MarketplacePaymentEventType) => {
    const paymentId = estadoPago?.pago?.id
    if (enviandoRef.current || !paymentId) return
    enviandoRef.current = true
    setEnviando(true)
    setErrorEnvio('')
    try {
      const resultado = await simulateMarketplacePaymentEvent(paymentId, type)
      setEstadoPago(resultado)
      if (resultado.solicitud_estado === 'ENVIADA') {
        setPaso('EXITO')
      } else if (resultado.pago?.estado === 'RECHAZADO') {
        setErrorEnvio('El pago de prueba fue rechazado. La solicitud no se envió; puedes intentarlo de nuevo mientras siga vigente la retención.')
      }
    } catch (error) {
      setErrorEnvio(error instanceof ApiRequestError
        ? error.message
        : 'No pudimos simular el resultado del pago. Intenta nuevamente.')
    } finally {
      enviandoRef.current = false
      setEnviando(false)
    }
  }

  const fechaResumen = solicitudCreada?.fecha_preferida ?? fechaSeleccionada
  const horaResumen = solicitudCreada?.hora_preferida.slice(0, 5) ?? slotSeleccionado?.horaInicio ?? ''
  const horaFinResumen = slotSeleccionado?.horaFin ?? horaResumen
  const descripcionResumen = solicitudCreada?.descripcion ?? descripcionLimpia

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
    >
      <div
        className="animate-safe-fade-in absolute inset-0 bg-navy-900/65 backdrop-blur-sm"
        aria-hidden="true"
        onMouseDown={cerrar}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reserva-modal-title"
        aria-describedby="reserva-modal-description"
        className="animate-safe-pop-in relative flex max-h-[88vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-line/70 bg-card shadow-[var(--shadow-float)]"
      >
        <header className="border-b border-line/70 px-4 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <div
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy-100 text-sm font-bold text-navy-700"
              aria-hidden="true"
            >
              {obtenerIniciales({
                nombres: colaborador.nombres,
                apellidos: colaborador.apellidos,
              })}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2
                  ref={dialogTitleRef}
                  id="reserva-modal-title"
                  tabIndex={-1}
                  className="text-lg font-semibold text-ink-900 outline-none"
                >
                  Solicitud con {nombreCompleto(colaborador)}
                </h2>
                <AyudaInfo tema="Solicitud de contacto" texto={AYUDA_MARKETPLACE.confirmar} />
              </div>
              <p id="reserva-modal-description" className="mt-1 text-xs leading-5 text-ink-500">
                Elige un servicio y una fecha preferida. El profesional confirmará la disponibilidad después.
              </p>
            </div>
            <button
              type="button"
              onClick={cerrar}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-surface hover:text-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
              aria-label="Cerrar solicitud"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {paso !== 'EXITO' && <ProgresoReserva paso={paso} />}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {paso === 1 && (
            <PasoServicio
              tituloRef={pasoTitleRef}
              servicios={servicios}
              servicioId={servicioId}
              onSeleccionar={seleccionarServicio}
            />
          )}

          {paso === 2 && servicioSeleccionado && (
            <PasoAgenda
              tituloRef={pasoTitleRef}
              fechaGroupRef={fechaGroupRef}
              horaGroupRef={horaGroupRef}
              descripcionRef={descripcionRef}
              zonaHoraria={availability?.zona_horaria ?? colaborador.zonaHoraria}
              cargando={cargandoDisponibilidad}
              errorDisponibilidad={errorDisponibilidad}
              onReintentar={() => setReintentoDisponibilidad((value) => value + 1)}
              fechasDisponibles={fechasDisponibles}
              fechaSeleccionada={fechaSeleccionada}
              onSeleccionarFecha={seleccionarFecha}
              slots={slots}
              horaSeleccionada={horaSeleccionada}
              onSeleccionarHora={seleccionarHora}
              descripcion={descripcion}
              onDescripcionChange={cambiarDescripcion}
              errorFecha={errorFecha}
              errorHora={errorHora}
              errorDescripcion={errorDescripcion}
              errorEnvio={errorEnvio}
            />
          )}

          {paso === 3 && servicioSeleccionado && slotSeleccionado && (
            <PasoConfirmar
              tituloRef={pasoTitleRef}
              resumen={{
                empresaNombre: empresaActiva.nombre,
                colaborador,
                servicio: servicioSeleccionado,
                fecha: fechaSeleccionada,
                horaInicio: slotSeleccionado.horaInicio,
                horaFin: slotSeleccionado.horaFin,
                descripcion: descripcionLimpia,
              }}
              errorEnvio={errorEnvio}
            />
          )}

          {paso === 'EXITO' && servicioSeleccionado && solicitudCreada && (
            <ReservaExito
              tituloRef={pasoTitleRef}
              resumen={{
                empresaNombre: empresaOrigenNombre,
                colaborador,
                servicio: servicioResumen ?? servicioSeleccionado,
                fecha: fechaResumen,
                horaInicio: horaResumen,
                horaFin: horaFinResumen,
                descripcion: descripcionResumen,
                zonaHoraria: solicitudCreada.zona_horaria,
                fechaEnvio: solicitudCreada.created_at,
              }}
            />
          )}

          {paso === 'PAGO' && servicioSeleccionado && solicitudCreada && (
            <section role="status" aria-live="polite" aria-labelledby="reserva-pago-titulo">
              <div className="mb-5 text-center">
                <Clock className="mx-auto h-12 w-12 text-navy-600" aria-hidden="true" />
                <h3
                  ref={pasoTitleRef}
                  id="reserva-pago-titulo"
                  tabIndex={-1}
                  className="mt-3 text-lg font-semibold text-ink-900 outline-none"
                >
                  Confirma el pago de tu solicitud
                </h3>
                <span className="mt-2 inline-flex rounded-full bg-amber-soft px-3 py-1 text-xs font-semibold text-amber-deep">
                  {pagoDevueltoPorRetencion
                    ? 'PAGO DEVUELTO'
                    : pagoMarketplace?.estado === 'RECHAZADO'
                      ? 'PAGO RECHAZADO'
                      : pagoMarketplace?.estado === 'APROBADO'
                        ? 'PAGO CONFIRMADO'
                        : 'PENDIENTE DE PAGO'}
                </span>
                <p className="mt-3 text-sm leading-6 text-ink-500">
                  {pagoDevueltoPorRetencion
                    ? 'El pago se confirmó después de vencer la retención y la devolución quedó registrada. La solicitud no se envió; elige otro horario si todavía necesitas el servicio.'
                    : retencionVencida
                      ? 'La retención venció. No se envió la solicitud; vuelve a elegir un horario disponible.'
                      : pagoMarketplace?.estado === 'RECHAZADO'
                        ? 'El pago no se confirmó y la solicitud no se envió. Puedes intentarlo de nuevo mientras siga vigente la retención.'
                        : pagoMarketplace?.estado === 'APROBADO'
                          ? 'El pago fue confirmado. Estamos verificando el envío de la solicitud.'
                          : 'El horario queda retenido por 10 minutos. El profesional recibirá la solicitud solo después de confirmar el pago.'}
                </p>
              </div>

              <dl className="mb-4 divide-y divide-line/70 overflow-hidden rounded-xl border border-line/70 bg-surface/50">
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-sm text-ink-500">Total de la cotización</dt>
                  <dd className="num text-sm font-semibold text-ink-900">
                    {formatUSD(Number(pagoMarketplace?.monto ?? solicitudCreada.monto_cotizado))}
                  </dd>
                </div>
                <div className="px-4 py-3 text-xs leading-5 text-ink-500">
                  No se agrega una comisión al total cotizado en esta versión de prueba.
                </div>
                <div className="px-4 py-3 text-xs leading-5 text-ink-500">
                  Retención hasta las{' '}
                  {solicitudCreada.hold_expira_at ? new Intl.DateTimeFormat('es-EC', {
                    timeZone: availability?.zona_horaria ?? colaborador.zonaHoraria,
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(new Date(solicitudCreada.hold_expira_at)) : '—'}{' '}
                  ({availability?.zona_horaria ?? colaborador.zonaHoraria}). La reserva no confirma una cita.
                </div>
              </dl>

              {estadoPago?.simulacion_permitida && pagoMarketplace?.estado === 'PENDIENTE' && (
                <p className="mb-4 rounded-lg border border-amber-brand/40 bg-amber-soft px-3 py-2 text-sm text-ink-700">
                  Modo de prueba: no se realiza ningún cobro real.
                </p>
              )}
              {errorEnvio && (
                <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-destructive">
                  {errorEnvio}
                </p>
              )}

              <ResumenSolicitud
                empresaNombre={empresaOrigenNombre}
                colaborador={colaborador}
                servicio={servicioResumen ?? servicioSeleccionado}
                fecha={fechaResumen}
                horaInicio={horaResumen}
                horaFin={horaFinResumen}
                descripcion={descripcionResumen}
              />
            </section>
          )}
        </div>

        <footer className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-line/70 bg-card px-4 py-3 sm:flex-row sm:flex-wrap sm:justify-end sm:px-6">
          {paso === 1 && (
            <>
              <Button type="button" variant="outline" size="lg" onClick={cerrar}>
                Cancelar
              </Button>
              <Button
                type="button"
                size="lg"
                disabled={!servicioSeleccionado}
                onClick={() => setPaso(2)}
              >
                Continuar
              </Button>
            </>
          )}

          {paso === 2 && (
            <>
              <Button type="button" variant="outline" size="lg" onClick={() => setPaso(1)}>
                <ChevronLeft aria-hidden="true" />
                Atrás
              </Button>
              <Button
                type="button"
                size="lg"
                disabled={cargandoDisponibilidad || errorDisponibilidad || fechasDisponibles.length === 0}
                onClick={continuarDesdeAgenda}
              >
                Revisar solicitud
              </Button>
            </>
          )}

          {paso === 3 && (
            <>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={enviando}
                onClick={() => setPaso(2)}
              >
                <ChevronLeft aria-hidden="true" />
                Atrás
              </Button>
              <Button type="button" size="lg" disabled={enviando} onClick={enviar}>
                <Send aria-hidden="true" />
                {enviando ? 'Enviando…' : 'Enviar solicitud'}
              </Button>
            </>
          )}

          {paso === 'PAGO' && (
            <>
              <Button type="button" variant="outline" size="lg" onClick={cerrar}>
                Cerrar por ahora
              </Button>
              {estadoPago?.simulacion_permitida && pagoMarketplace?.estado === 'PENDIENTE' && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled={enviando || retencionVencida}
                    onClick={() => void simularResultadoPago('payment.failed')}
                  >
                    Simular pago rechazado
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    disabled={enviando || retencionVencida}
                    onClick={() => void simularResultadoPago('payment.succeeded')}
                  >
                    {enviando ? 'Procesando…' : 'Simular pago aprobado'}
                  </Button>
                </>
              )}
              {puedeReintentarPago && (
                <Button
                  type="button"
                  size="lg"
                  disabled={enviando}
                  onClick={() => void reintentarPago()}
                >
                  {enviando ? 'Procesando…' : pagoMarketplace ? 'Reintentar pago' : 'Intentar pago'}
                </Button>
              )}
            </>
          )}

          {paso === 'EXITO' && (
            <Button type="button" size="lg" onClick={cerrar}>
              Cerrar
            </Button>
          )}
        </footer>
      </div>
    </div>
  )
}
