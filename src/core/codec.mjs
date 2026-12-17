// A small, strict JSON subset shared by the browser and the offline CLI.
// Every signed number is an integer. No implicit Date, toJSON or Unicode repair.
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
export const MAX_BYTES = 256 * 1024

export class Refusal extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

export function insist(ok, code = 'MALFORMED') {
  if (!ok) throw new Refusal(code)
}

export function safeCode(error) {
  return error instanceof Refusal ? error.code : 'INTERNAL_FAILURE'
}

export function exact(object, keys, code = 'UNSUPPORTED_FIELD') {
  insist(object !== null && typeof object === 'object' &&
    Object.getPrototypeOf(object) === Object.prototype &&
    Object.keys(object).length === keys.length && keys.every(k => Object.hasOwn(object, k)), code)
}

export function integer(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  insist(Number.isSafeInteger(value) && value >= min && value <= max && !Object.is(value, -0))
  return value
}

export function bytes(str) {
  insist(typeof str === 'string' && str.isWellFormed())
  return encoder.encode(str)
}

export function decode(data) {
  try { return decoder.decode(data) } catch { throw new Refusal('INVALID_UTF8') }
}

export function canonical(value, level = 0) {
  insist(level < 24)
  if (value === null || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') return JSON.stringify(integer(value, Number.MIN_SAFE_INTEGER))
  if (typeof value === 'string') {
    insist(value.isWellFormed())
    return JSON.stringify(value)
  }
  insist(typeof value === 'object')
  const keys = Object.keys(value)
  insist(keys.length < 4096)
  if (Array.isArray(value)) {
    insist(keys.length === value.length && keys.every((k, i) => k === String(i)))
    return '[' + value.map(v => canonical(v, level + 1)).join(',') + ']'
  }
  insist(Object.getPrototypeOf(value) === Object.prototype)
  return '{' + keys.sort().map(k => {
    insist(k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && k.isWellFormed())
    return JSON.stringify(k) + ':' + canonical(value[k], level + 1)
  }).join(',') + '}'
}

export function parseWire(text) {
  insist(typeof text === 'string' && text.length <= MAX_BYTES &&
    bytes(text).length <= MAX_BYTES, 'SIZE_LIMIT')
  let value
  try { value = JSON.parse(text) } catch { throw new Refusal('INVALID_JSON') }
  // Reject duplicate keys, escaped aliases, non-canonical numbers and trailing data.
  insist(canonical(value) === text, 'NON_CANONICAL_JSON')
  return value
}

// Application input may include indentation and unordered keys. JSON.parse
// alone would silently keep the last duplicate (even escaped key aliases).
export function parseInput(text) {
  insist(typeof text === 'string' && bytes(text).length <= MAX_BYTES, 'SIZE_LIMIT')
  let value
  try { value = JSON.parse(text) } catch { throw new Refusal('INVALID_JSON') }
  const stack = []
  const tokens = text.matchAll(/"(?:\\.|[^"\\])*"|[{}[\]:]/gu)
  let previous
  for (const [token] of tokens) {
    if (token === '{' || token === '[') {
      insist(stack.length < 23, 'SIZE_LIMIT')
      stack.push(new Set())
    } else if (token === '}' || token === ']') stack.pop()
    else if (token === ':') {
      const keys = stack.at(-1)
      const key = JSON.parse(previous)
      insist(!keys.has(key) && !['__proto__', 'constructor', 'prototype'].includes(key), 'AMBIGUOUS_KEY')
      keys.add(key)
    }
    previous = token
  }
  return value
}

export function b64(data) {
  const values = new Uint8Array(data)
  let raw = ''
  for (let i = 0; i < values.length; i += 8192) {
    raw += String.fromCharCode(...values.subarray(i, i + 8192))
  }
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

export function un64(str, length) {
  insist(typeof str === 'string' && str.length <= MAX_BYTES && /^[A-Za-z0-9_-]+$/u.test(str))
  let raw
  try { raw = atob(str.replaceAll('-', '+').replaceAll('_', '/')) } catch { throw new Refusal('MALFORMED') }
  const data = Uint8Array.from(raw, ch => ch.charCodeAt(0))
  insist((length === undefined || length === data.length) && b64(data) === str)
  return data
}

export const random = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n)))

export async function digest(value) {
  return b64(await crypto.subtle.digest('SHA-256', bytes(canonical(value))))
}

export function fixed(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(fixed)
    Object.freeze(value)
  }
  return value
}
