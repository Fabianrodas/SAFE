import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveVideoPlayback } from './videoPlayback'

// La CSP del despliegue debe dejar cargar los reproductores que VideoModal embebe; si no, los
// tutoriales funcionan en desarrollo y quedan en blanco en producción.
function deployedDirective(name: string): string[] {
  const caddyfile = readFileSync(resolve(__dirname, '../../../../deploy/Caddyfile'), 'utf8')
  const policy = caddyfile.match(/Content-Security-Policy "([^"]+)"/)?.[1] ?? ''
  const directive = policy.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name} `))
  return directive?.split(/\s+/).slice(1) ?? []
}

describe('deploy CSP for tutorial videos', () => {
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://vimeo.com/123456789',
  ])('allows the embedded player origin for %s', (url) => {
    const playback = resolveVideoPlayback(url)
    expect(playback?.kind).toBe('embed')
    const origin = new URL(playback?.kind === 'embed' ? playback.src : '').origin

    expect(deployedDirective('frame-src')).toContain(origin)
  })
})
