const PROTOCOLOS_PERMITIDOS = new Set(['https:', 'blob:'])

export function esUrlDocumentoPermitida(url?: string): boolean {
  if (!url?.trim()) return false

  try {
    const parsed = new URL(url)
    if (!PROTOCOLOS_PERMITIDOS.has(parsed.protocol)) return false
    if (parsed.protocol === 'blob:') return true
    return Boolean(parsed.hostname) && !parsed.username && !parsed.password
  } catch {
    return false
  }
}
