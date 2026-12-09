import { useEffect, useState, type FormEvent } from 'react'
import { ArrowUpRight, Mail, MapPin, Phone } from 'lucide-react'
import {
  getCurrentLegalDocuments,
  submitPublicContactRequest,
  type PublicContactRequestReceipt,
} from '@/api/public'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useReveal } from '@/hooks/useReveal'
import { cn } from '@/lib/utils'
import { useContactoDraft, type ContactoDraft } from './contactoDraftStore'

const INTERESES = [
  'Declaraciones del SRI',
  'Contabilidad y libros contables',
  'Facturación electrónica',
  'Nómina y roles de pago',
  'Reportes e indicadores financieros',
  'Simulador tributario',
  'Asesoría legal y contable',
  'Otro',
] as const

const MAPS_QUERY = encodeURIComponent('Universidad Espíritu Santo, Samborondón, Ecuador')
const MAPS_DIRECTIONS_HREF = `https://www.google.com/maps/search/?api=1&query=${MAPS_QUERY}`

function crearClaveIdempotencia(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  const bytes = new Uint8Array(16)
  globalThis.crypto?.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function ContactoPage({ onIrPrivacidad }: { onIrPrivacidad?: () => void }) {
  const { ref, inView } = useReveal<HTMLElement>()
  const [privacyDocumentId, setPrivacyDocumentId] = useState<string | null>(null)
  const [privacyLoading, setPrivacyLoading] = useState(true)
  const [privacyError, setPrivacyError] = useState<string | null>(null)
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [receipt, setReceipt] = useState<PublicContactRequestReceipt | null>(null)
  const { draft, setDraft, idempotencyKey, setIdempotencyKey } = useContactoDraft()

  useEffect(() => {
    let mounted = true
    getCurrentLegalDocuments()
      .then((documents) => {
        const privacyNotice = documents.find((document) => document.type === 'PRIVACIDAD')
        if (!mounted) return
        if (privacyNotice) {
          setPrivacyDocumentId(privacyNotice.id)
          setPrivacyError(null)
        } else {
          setPrivacyError('No encontramos una Política de Privacidad vigente. Intenta más tarde.')
        }
      })
      .catch(() => {
        if (mounted) {
          setPrivacyError('No pudimos cargar la Política de Privacidad. Intenta nuevamente.')
        }
      })
      .finally(() => {
        if (mounted) setPrivacyLoading(false)
      })
    return () => { mounted = false }
  }, [])

  function cambiarCampo<K extends keyof ContactoDraft>(campo: K, valor: ContactoDraft[K]) {
    setDraft((actual) => ({ ...actual, [campo]: valor }))
    setErrorEnvio(null)
    setReceipt(null)
    setIdempotencyKey(null)
  }

  async function enviarConsulta(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorEnvio(null)
    setReceipt(null)
    if (!privacyDocumentId) {
      setErrorEnvio(privacyError ?? 'No pudimos confirmar la Política de Privacidad vigente.')
      return
    }
    if (!draft.aceptaTratamiento) {
      setErrorEnvio('Acepta la Política de Privacidad para registrar tu consulta.')
      return
    }

    const key = idempotencyKey ?? crearClaveIdempotencia()
    setIdempotencyKey(key)
    setEnviando(true)
    try {
      const result = await submitPublicContactRequest({
        nombres: draft.nombres,
        apellidos: draft.apellidos,
        empresa: draft.empresa,
        correo: draft.correo,
        intereses: draft.intereses,
        mensaje: draft.mensaje,
        documento_privacidad_id: privacyDocumentId,
        consentimiento_privacidad: true,
      }, key)
      setReceipt(result)
      setDraft({
        nombres: '',
        apellidos: '',
        empresa: '',
        correo: '',
        intereses: [],
        mensaje: '',
        aceptaTratamiento: false,
      })
      setIdempotencyKey(null)
    } catch (error) {
      const code = (error as { code?: string } | null)?.code
      setErrorEnvio(error instanceof Error
        ? error.message
        : 'No pudimos registrar tu consulta. Conservamos tus datos para que puedas reintentar.')
      if (code === 'PRIVACY_NOTICE_CHANGED') {
        setIdempotencyKey(null)
        setDraft((actual) => ({ ...actual, aceptaTratamiento: false }))
        try {
          const documents = await getCurrentLegalDocuments()
          const currentNotice = documents.find((document) => document.type === 'PRIVACIDAD')
          if (currentNotice) setPrivacyDocumentId(currentNotice.id)
        } catch {
          setPrivacyError('No pudimos actualizar la Política de Privacidad. Intenta nuevamente.')
        }
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <section ref={ref} className="relative w-full overflow-hidden bg-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(120%_90%_at_16%_-10%,var(--color-navy-100)_0%,rgba(227,237,247,0.5)_35%,rgba(227,237,247,0.15)_60%,rgba(255,255,255,0)_82%)]" />
      <div className="animate-safe-drift-a pointer-events-none absolute -right-20 top-10 hidden h-[300px] w-[300px] rounded-full bg-emerald-brand/[0.06] blur-3xl sm:block" />

      <div className="relative mx-auto max-w-6xl px-6 py-20 sm:px-8 lg:py-24">
        <div className={cn('max-w-2xl', inView ? 'animate-safe-fade-up' : 'opacity-0')}>
          <h1 className="font-display text-3xl font-semibold leading-tight text-navy-900 sm:text-4xl lg:text-[2.75rem]">
            Hablemos de las finanzas de tu empresa
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink-700">
            Cuéntanos qué necesitas para resolver tus dudas o coordinar una demo. Guardaremos tu
            consulta para que el equipo de SAFE pueda revisarla; por ahora no se envía un correo automático.
            También puedes escribirnos a{' '}
            <a href="mailto:contacto@safe.ec" className="font-semibold text-navy-500 underline">contacto@safe.ec</a>.
          </p>
        </div>

        <div className="mt-14 grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <div
            className={cn('flex h-full flex-col', inView ? 'animate-safe-fade-up' : 'opacity-0')}
            style={inView ? { animationDelay: '100ms' } : undefined}
          >
            <form
                className="flex h-full flex-col"
                onSubmit={enviarConsulta}
              >
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="contacto-nombres">Nombres</Label>
                    <Input
                      id="contacto-nombres"
                      placeholder="María"
                      className="mt-1.5 h-11"
                      value={draft.nombres}
                      onChange={(event) => cambiarCampo('nombres', event.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="contacto-apellidos">Apellidos</Label>
                    <Input
                      id="contacto-apellidos"
                      placeholder="Cedeño"
                      className="mt-1.5 h-11"
                      value={draft.apellidos}
                      onChange={(event) => cambiarCampo('apellidos', event.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="contacto-empresa">Nombre de la empresa</Label>
                  <Input
                    id="contacto-empresa"
                    placeholder="Mi Empresa S.A."
                    className="mt-1.5 h-11"
                    value={draft.empresa}
                    onChange={(event) => cambiarCampo('empresa', event.target.value)}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="contacto-email">Correo electrónico</Label>
                  <Input
                    id="contacto-email"
                    type="email"
                    autoComplete="email"
                    placeholder="tu@empresa.ec"
                    className="mt-1.5 h-11"
                    value={draft.correo}
                    onChange={(event) => cambiarCampo('correo', event.target.value)}
                    required
                  />
                </div>

                <div>
                  <Label>¿Qué te interesa?</Label>
                  <div className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                    {INTERESES.map((interes) => (
                      <div key={interes} className="flex items-center gap-2">
                        <Checkbox
                          id={`interes-${interes}`}
                          checked={draft.intereses.includes(interes)}
                          onCheckedChange={(checked) => cambiarCampo(
                            'intereses',
                            checked
                              ? [...draft.intereses, interes]
                              : draft.intereses.filter((value) => value !== interes),
                          )}
                        />
                        <Label
                          htmlFor={`interes-${interes}`}
                          className="text-sm font-normal text-ink-700"
                        >
                          {interes}
                        </Label>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <Label htmlFor="contacto-mensaje">Cuéntanos más (opcional)</Label>
                  <Textarea
                    id="contacto-mensaje"
                    placeholder="¿Cuántas personas trabajan en tu empresa? ¿Qué te gustaría resolver con SAFE?"
                    className="mt-1.5"
                    rows={4}
                    value={draft.mensaje}
                    onChange={(event) => cambiarCampo('mensaje', event.target.value)}
                  />
                </div>

                <div className="flex items-start gap-2.5">
                  <Checkbox
                    id="contacto-acepto"
                    aria-label="He leído y acepto la Política de Privacidad y el tratamiento de mis datos personales"
                    checked={draft.aceptaTratamiento}
                    onCheckedChange={(checked) => cambiarCampo('aceptaTratamiento', checked === true)}
                    disabled={privacyLoading || !privacyDocumentId || enviando}
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor="contacto-acepto"
                    className="text-sm font-normal leading-relaxed text-ink-700"
                  >
                    He leído y acepto la{' '}
                    <button
                      type="button"
                      onClick={onIrPrivacidad}
                      className="font-semibold text-navy-500 hover:text-navy-600 hover:underline"
                    >
                      Política de Privacidad
                    </button>{' '}
                    y el tratamiento de mis datos personales.
                  </Label>
                </div>
                </div>

                <div className="mt-auto pt-8">
                  <Button
                    type="submit"
                    size="lg"
                    className="w-full hover:scale-[1.01]"
                    disabled={privacyLoading || !privacyDocumentId || enviando}
                  >
                    {enviando ? 'Registrando consulta…' : 'Enviar mensaje'}
                  </Button>
                </div>
              </form>
              {(privacyError || errorEnvio) && (
                <p role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                  {errorEnvio ?? privacyError}
                  {errorEnvio && ' Tus datos permanecen en el formulario; puedes reintentar sin volver a escribirlos.'}
                </p>
              )}
              {receipt && (
                <p role="status" className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">
                  Recibimos tu consulta con la referencia {receipt.solicitud_id}. El equipo de SAFE podrá revisarla;
                  no se envió un correo automático.
                </p>
              )}
          </div>

          <div
            className={cn(inView ? 'animate-safe-fade-up' : 'opacity-0')}
            style={inView ? { animationDelay: '180ms' } : undefined}
          >
            <div className="relative aspect-[4/5] overflow-hidden rounded-3xl border border-line shadow-[var(--shadow-float)] sm:aspect-square">
              <a
                href={MAPS_DIRECTIONS_HREF}
                target="_blank"
                rel="noreferrer"
                className="flex h-full w-full flex-col items-center justify-center gap-3 bg-navy-50 p-6 text-center text-navy-900 transition-colors hover:bg-navy-100"
              >
                <MapPin className="h-10 w-10 text-navy-500" aria-hidden="true" />
                <span className="text-lg font-semibold">UEES, Samborondón</span>
                <span className="text-sm text-navy-600 underline">Abrir ubicación en Google Maps</span>
              </a>
            </div>

            <div className="mt-6 space-y-4">
              <div className="flex gap-3">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-navy-500" />
                <div>
                  <p className="text-sm font-semibold text-navy-900">
                    Universidad Espíritu Santo (UEES)
                  </p>
                  <p className="text-sm text-ink-700">
                    Km. 2.5 vía Samborondón, Samborondón, Ecuador
                  </p>
                  <a
                    href={MAPS_DIRECTIONS_HREF}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-navy-500 transition-colors hover:text-navy-600 hover:underline"
                  >
                    Cómo llegar
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              <div className="flex gap-3">
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-navy-500" />
                <div>
                  <p className="text-sm font-semibold text-navy-900">Correo</p>
                  <a
                    href="mailto:contacto@safe.ec"
                    className="text-sm text-ink-700 transition-colors hover:text-navy-600 hover:underline"
                  >
                    contacto@safe.ec
                  </a>
                </div>
              </div>

              <div className="flex gap-3">
                <Phone className="mt-0.5 h-5 w-5 shrink-0 text-navy-500" />
                <div>
                  <p className="text-sm font-semibold text-navy-900">Teléfono</p>
                  <a
                    href="tel:+593960000000"
                    className="text-sm text-ink-700 transition-colors hover:text-navy-600 hover:underline"
                  >
                    +593 96 000 0000
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
