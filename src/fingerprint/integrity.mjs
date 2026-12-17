import { bytes, insist } from '../core/codec.mjs'
import { pins } from './pins.mjs'

// Detect stale, mixed and modified resources within a trusted copy of the
// application. Authenticating the application itself is a separate step.
export async function checkData(key, data) {
  insist(Object.hasOwn(pins, key), 'FINGERPRINT_RESOURCE')
  const digest = await crypto.subtle.digest('SHA-256', bytes(JSON.stringify(data)))
  const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
  insist(hex === pins[key], 'FINGERPRINT_RESOURCE')
  return data
}
