import { render, screen } from '@testing-library/react'
import { QRCodeSVG } from 'qrcode.react'
import { describe, expect, it, vi } from 'vitest'
import { MfaEnrollmentQr } from './MfaEnrollmentQr'

vi.mock('qrcode.react', () => ({
  QRCodeSVG: vi.fn(() => { throw new Error('QR rendering failed') }),
}))

describe('MfaEnrollmentQr rendering failure', () => {
  it('passes the exact enrollment URI and scan settings to the QR renderer', () => {
    const uri = 'otpauth://totp/SAFE:admin%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=SAFE&algorithm=SHA1&digits=6&period=30'
    vi.mocked(QRCodeSVG).mockImplementationOnce(() => <svg />)
    render(<MfaEnrollmentQr otpauthUri={uri} manualSecret="JBSWY3DPEHPK3PXP" />)
    const calls = vi.mocked(QRCodeSVG).mock.calls
    expect(calls[calls.length - 1]?.[0]).toMatchObject({
      value: uri, size: 208, level: 'M', marginSize: 4,
      title: 'Código QR para configurar SAFE en la aplicación autenticadora',
      bgColor: '#ffffff', fgColor: '#000000',
    })
  })

  it('announces the failure and keeps the manual secret available', () => {
    // React reports caught rendering errors in development; the boundary itself must not log.
    const reactError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(<MfaEnrollmentQr otpauthUri="otpauth://totp/SAFE?secret=ABC" manualSecret="ABC" />)
      expect(screen.getByRole('alert')).toBeVisible()
      expect(screen.getByText('ABC')).toBeVisible()
      expect(screen.getByText('No puedo escanear el QR').closest('details')).toHaveAttribute('open')
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
    } finally {
      reactError.mockRestore()
    }
  })
})
