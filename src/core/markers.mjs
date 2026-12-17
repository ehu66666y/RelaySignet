import { exact, insist } from './codec.mjs'

export const surfaces = ['prompt', 'code', 'tool', 'hold']
export function newMarkers() {
  const roles = {}
  for (const role of surfaces) {
    const bytes = crypto.getRandomValues(new Uint8Array(20))
    roles[role] = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
  }
  return { kind: 'relaysignet.markers.v1', roles }
}

export function validateMarkers(value) {
  exact(value, ['kind', 'roles'])
  exact(value.roles, surfaces)
  insist(value.kind === 'relaysignet.markers.v1' &&
    Object.values(value.roles).every(s => typeof s === 'string' && /^[0-9a-f]{40}$/u.test(s)) &&
    new Set(Object.values(value.roles)).size === surfaces.length, 'BAD_MARKERS')
  return value
}

// Inspect local UTF-8 streams without parsing HTML, expanding archives, logging
// filenames or retaining content. Track presence per role, never quote results.
export async function inspectCopies(value, sources) {
  const { roles } = validateMarkers(value)
  insist(sources.length > 0 && sources.length <= 64, 'COPY_COUNT')
  const hits = new Set()
  let total = 0
  for (const source of sources) {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let tail = ''
    let started = false
    const consume = chunk => {
      const raw = tail + chunk
      insist(!raw.includes('\0') && (started || !raw.startsWith('PK\u0003\u0004')), 'UNPACK_FIRST')
      const plain = raw.replace(/\\u00([0-9a-f]{2})/giu, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      for (const key of surfaces) if (plain.includes(roles[key])) hits.add(key)
      // A 40-character ASCII mark can occupy 240 characters with JSON escapes.
      tail = raw.slice(-248)
      started ||= raw.length >= 4
    }
    for await (const bytes of source) {
      total += bytes.byteLength
      insist(total <= 256 * 1024 * 1024, 'COPY_SIZE')
      consume(decoder.decode(bytes, { stream: true }))
    }
    consume(decoder.decode())
  }
  return {
    status: hits.has('hold') ? 'contaminated' : hits.size ? 'observed' : 'unknown',
    found: surfaces.filter(key => hits.has(key)), documents: sources.length,
    accountProtectionVerified: false
  }
}
