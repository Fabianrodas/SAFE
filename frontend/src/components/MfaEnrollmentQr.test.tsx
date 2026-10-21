import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MfaEnrollmentQr } from './MfaEnrollmentQr'

const uri = 'otpauth://totp/SAFE:admin%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=SAFE&algorithm=SHA1&digits=6&period=30'
const secret = 'JBSWY3DPEHPK3PXP'
const title = 'Código QR para configurar SAFE en la aplicación autenticadora'

describe('MfaEnrollmentQr', () => {
  it('renders a real accessible SVG without displaying the URI', () => {
    render(<MfaEnrollmentQr otpauthUri={uri} manualSecret={secret} />)
    const qr = screen.getByRole('img', { name: title })
    expect(qr.tagName.toLowerCase()).toBe('svg')
    expect(qr.querySelector('path')).not.toBeNull()
    expect(screen.queryByText(uri)).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(uri)
  })

  it('keeps the manual secret hidden until the disclosure is activated', () => {
    render(<MfaEnrollmentQr otpauthUri={uri} manualSecret={secret} />)
    expect(screen.getByText(secret)).not.toBeVisible()
    fireEvent.click(screen.getByText('No puedo escanear el QR'))
    expect(screen.getByText(secret)).toBeVisible()
  })

  it.each(['not a URI', 'https://example.org/?secret=ABC', 'otpauth://hotp/SAFE?secret=ABC', 'otpauth://totp/SAFE', 'otpauth://totp/SAFE?secret=', 'otpauth://totp/SAFE?secret=%20'])('opens an accessible manual fallback for invalid input: %s', (invalidUri) => {
    render(<MfaEnrollmentQr otpauthUri={invalidUri} manualSecret={secret} />)
    expect(screen.getByRole('alert')).toBeVisible()
    expect(screen.getByText(secret)).toBeVisible()
    expect(screen.getByText('No puedo escanear el QR').closest('details')).toHaveAttribute('open')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
