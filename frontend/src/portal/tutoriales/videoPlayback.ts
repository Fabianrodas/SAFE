export type VideoPlayback =
  | { kind: 'embed'; provider: 'YouTube' | 'Vimeo'; src: string; externalUrl: string }
  | { kind: 'file'; src: string; externalUrl: string }
  | { kind: 'external'; externalUrl: string }

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/
const VIMEO_ID = /^\d{5,12}$/
const LOCAL_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.intranet']

function isNonPublicIpv4(hostname: string): boolean {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return true
  const octets = hostname.split('.').map(Number)
  if (octets.some((octet) => octet > 255)) return true
  const [first, second, third] = octets
  return first === 0 || first === 10 || first === 127 || first >= 224
    || (first === 100 && second >= 64 && second <= 127)
    || (first === 169 && second === 254)
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && (
      (second === 0 && (third === 0 || third === 2))
      || second === 168
      || (second === 88 && third === 99)
    ))
    || (first === 198 && (second === 18 || second === 19 || (second === 51 && third === 100)))
    || (first === 203 && second === 0 && third === 113)
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (host === 'localhost' || LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true
  if (host.includes(':')) {
    const mappedIpv4 = host.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/)
    if (mappedIpv4) return isNonPublicIpv4(mappedIpv4[1]!)
    const mappedHex = host.match(/^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/)
    if (mappedHex) {
      const high = Number.parseInt(mappedHex[1]!, 16)
      const low = Number.parseInt(mappedHex[2]!, 16)
      return isNonPublicIpv4(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`)
    }
    return host === '::' || host === '::1' || host.startsWith('::') || host.startsWith('fc')
      || host.startsWith('fd') || host.startsWith('fe80:') || host.startsWith('fec0:')
      || host.startsWith('ff')
  }
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return !host.includes('.')
  return isNonPublicIpv4(host)
}

function youtubeId(url: URL): string | null {
  const host = url.hostname.toLowerCase()
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0]
    return id && YOUTUBE_ID.test(id) ? id : null
  }
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
    return null
  }
  const parts = url.pathname.split('/').filter(Boolean)
  const id = url.pathname === '/watch'
    ? url.searchParams.get('v')
    : ['embed', 'shorts', 'live'].includes(parts[0] ?? '') ? parts[1] : null
  return id && YOUTUBE_ID.test(id) ? id : null
}

function vimeoEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase()
  if (!['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) return null
  const parts = url.pathname.split('/').filter(Boolean)
  const idIndex = parts.findIndex((part) => VIMEO_ID.test(part))
  if (idIndex < 0) return null
  const id = parts[idIndex]
  const embed = new URL(`https://player.vimeo.com/video/${id}`)
  const privateHash = url.searchParams.get('h') ?? parts[idIndex + 1]
  if (privateHash && /^[A-Za-z0-9]+$/.test(privateHash)) embed.searchParams.set('h', privateHash)
  return embed.toString()
}

export function resolveVideoPlayback(value: string): VideoPlayback | null {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || isPrivateHost(url.hostname)) {
    return null
  }

  const id = youtubeId(url)
  if (id) {
    return {
      kind: 'embed',
      provider: 'YouTube',
      src: `https://www.youtube-nocookie.com/embed/${id}`,
      externalUrl: url.toString(),
    }
  }
  const vimeo = vimeoEmbed(url)
  if (vimeo) return { kind: 'embed', provider: 'Vimeo', src: vimeo, externalUrl: url.toString() }
  if (/\.(mp4|m4v|mov|webm|ogv|ogg)$/i.test(url.pathname)) {
    return { kind: 'file', src: url.toString(), externalUrl: url.toString() }
  }
  return { kind: 'external', externalUrl: url.toString() }
}
