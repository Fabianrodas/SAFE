import { Component, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'

type MfaEnrollmentQrProps = {
  otpauthUri: string
  manualSecret: string
}

function ManualFallback({ manualSecret, open = false }: { manualSecret: string; open?: boolean }) {
  return (
    <details className="mt-3 text-sm" open={open}>
      <summary className="cursor-pointer font-medium">No puedo escanear el QR</summary>
      <code className="mt-2 block break-all rounded bg-white p-2 text-sm">{manualSecret}</code>
    </details>
  )
}

function QrFallback({ manualSecret }: { manualSecret: string }) {
  return (
    <>
      <p role="alert" className="mt-2 text-sm text-destructive">
        No pudimos mostrar el código QR. Usa la clave manual para configurar tu aplicación autenticadora.
      </p>
      <ManualFallback manualSecret={manualSecret} open />
    </>
  )
}

class QrErrorBoundary extends Component<{ children: ReactNode; manualSecret: string }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? <QrFallback manualSecret={this.props.manualSecret} /> : this.props.children
  }
}

function isTotpUri(value: string): boolean {
  try {
    const uri = new URL(value)
    return value.startsWith('otpauth://totp/') && uri.protocol === 'otpauth:' &&
      uri.hostname === 'totp' && Boolean(uri.searchParams.get('secret')?.trim())
  } catch {
    return false
  }
}

export function MfaEnrollmentQr({ otpauthUri, manualSecret }: MfaEnrollmentQrProps): JSX.Element {
  if (!isTotpUri(otpauthUri)) return <QrFallback manualSecret={manualSecret} />

  return (
    <QrErrorBoundary key={otpauthUri} manualSecret={manualSecret}>
      <div className="mt-3 w-fit max-w-full rounded bg-white">
        <QRCodeSVG
          value={otpauthUri}
          size={208}
          level="M"
          marginSize={4}
          title="Código QR para configurar SAFE en la aplicación autenticadora"
          role="img"
          bgColor="#ffffff"
          fgColor="#000000"
          className="h-auto max-w-full"
        />
      </div>
      <ManualFallback manualSecret={manualSecret} />
    </QrErrorBoundary>
  )
}
