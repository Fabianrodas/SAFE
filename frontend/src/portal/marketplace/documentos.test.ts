import { describe, expect, it } from 'vitest'
import { esUrlDocumentoPermitida } from './documentos'

describe('esUrlDocumentoPermitida', () => {
  it('rejects relative private storage locators instead of treating them as same-origin links', () => {
    expect(esUrlDocumentoPermitida('applications/8df7a9f0/cv-object-key')).toBe(false)
    expect(esUrlDocumentoPermitida('private/cv-key')).toBe(false)
    expect(esUrlDocumentoPermitida('private-asset://applications/private/cv')).toBe(false)
  })

  it('allows absolute document URLs and local object URLs', () => {
    expect(esUrlDocumentoPermitida('https://files.example/cv.pdf')).toBe(true)
    expect(esUrlDocumentoPermitida('blob:https://safe.local/preview')).toBe(true)
  })

  it('rejects executable or incomplete URLs', () => {
    expect(esUrlDocumentoPermitida('javascript:alert(1)')).toBe(false)
    expect(esUrlDocumentoPermitida('https://')).toBe(false)
    expect(esUrlDocumentoPermitida('')).toBe(false)
  })
})
