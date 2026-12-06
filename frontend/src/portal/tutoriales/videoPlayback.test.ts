import { describe, expect, it } from 'vitest'
import { resolveVideoPlayback } from './videoPlayback'

describe('resolveVideoPlayback', () => {
  it('uses privacy-preserving official players for YouTube and Vimeo links', () => {
    expect(resolveVideoPlayback('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
      kind: 'embed',
      provider: 'YouTube',
      src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      externalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    })
    expect(resolveVideoPlayback('https://vimeo.com/123456789')).toEqual({
      kind: 'embed',
      provider: 'Vimeo',
      src: 'https://player.vimeo.com/video/123456789',
      externalUrl: 'https://vimeo.com/123456789',
    })
  })

  it('recognizes direct video files and leaves other public links as an external fallback', () => {
    expect(resolveVideoPlayback('https://media.example.test/training.webm?token=preview')).toMatchObject({
      kind: 'file',
      src: 'https://media.example.test/training.webm?token=preview',
    })
    expect(resolveVideoPlayback('https://media.example.test/watch')).toMatchObject({
      kind: 'external',
      externalUrl: 'https://media.example.test/watch',
    })
  })

  it('never embeds lookalike provider domains, private hosts, or non-HTTPS links', () => {
    expect(resolveVideoPlayback('https://youtube.com.attacker.test/watch?v=dQw4w9WgXcQ')?.kind).toBe('external')
    expect(resolveVideoPlayback('http://youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(resolveVideoPlayback('https://127.0.0.1/video.mp4')).toBeNull()
    expect(resolveVideoPlayback('not a URL')).toBeNull()
  })

  it('blocks non-public IPv4 destinations inside IPv6 and reserved address ranges', () => {
    expect(resolveVideoPlayback('https://[::ffff:127.0.0.1]/private.mp4')).toBeNull()
    expect(resolveVideoPlayback('https://192.0.0.1/private.mp4')).toBeNull()
    expect(resolveVideoPlayback('https://192.0.2.12/private.mp4')).toBeNull()
    expect(resolveVideoPlayback('https://192.88.99.12/private.mp4')).toBeNull()
    expect(resolveVideoPlayback('https://192.0.1.12/training.mp4')?.kind).toBe('file')
  })
})
