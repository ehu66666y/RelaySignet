// Experimental, single-exchange lab transport. It cannot attest real hardware.
import {
  b64, bytes, canonical, decode, digest, exact, insist, integer, parseWire, Refusal, un64
} from '../core/codec.mjs'

const subtle = crypto.subtle
const label = 'RelaySignet/synthetic/v1/'
export const newSigner = () => subtle.generateKey('Ed25519', false, ['sign', 'verify'])
export const newAgreement = () => subtle.generateKey('X25519', false, ['deriveBits'])
export const publicKey = async pair => b64(await subtle.exportKey('raw', pair.publicKey))

function signedBytes(context, body) {
  return bytes(label + context + '\n' + canonical(body))
}

export async function signed(pair, context, body) {
  const copy = structuredClone(body)
  const sig = await subtle.sign('Ed25519', pair.privateKey, signedBytes(context, copy))
  return { body: copy, signature: b64(sig) }
}

export async function verifySigned(publicB64, context, envelope, error) {
  try {
    exact(envelope, ['body', 'signature'])
    const body = structuredClone(envelope.body)
    const key = await subtle.importKey('raw', un64(publicB64, 32), 'Ed25519', false, ['verify'])
    const ok = await subtle.verify('Ed25519', key, un64(envelope.signature, 64), signedBytes(context, body))
    insist(ok, error)
    return body
  } catch {
    throw new Refusal(error)
  }
}

async function derive(pair, peerKey, transcript) {
  const peer = await subtle.importKey('raw', un64(peerKey, 32), 'X25519', false, [])
  const secret = new Uint8Array(await subtle.deriveBits({ name: 'X25519', public: peer }, pair.privateKey, 256))
  try {
    insist(secret.some(v => v !== 0), 'KEY_REJECTED')
    const material = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
    const key = direction => subtle.deriveKey({
      name: 'HKDF', hash: 'SHA-256', salt: un64(transcript, 32),
      info: bytes(label + direction)
    }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    return { request: await key('request'), response: await key('response') }
  } finally { secret.fill(0) }
}

// Both directions get independent keys. A sequence is consumed before any await.
// No key may be shared between sessions. A failed open permanently burns the channel.
export async function endpoint(role, pair, evidence) {
  insist(role === 'client' || role === 'worker')
  const isClient = role === 'client'
  const { clientKey, serverKey } = evidence.body
  insist((await publicKey(pair)) === (isClient ? clientKey : serverKey), 'KEY_BINDING')
  const session = await digest(evidence)
  let keys
  try { keys = await derive(pair, isClient ? serverKey : clientKey, session) }
  catch { throw new Refusal('KEY_REJECTED') }
  let tx = 0
  let rx = 0
  let closed = false
  function params(direction, seq) {
    const iv = new Uint8Array(12)
    new DataView(iv.buffer).setUint32(8, integer(seq, 0, direction === 'request' ? 0 : 255))
    return {
      name: 'AES-GCM', iv, tagLength: 128,
      additionalData: bytes(canonical({ session, direction, seq }))
    }
  }
  return {
    session,
    close() { closed = true },
    async seal(payload) {
      insist(!closed, 'CHANNEL_CLOSED')
      try {
        const direction = isClient ? 'request' : 'response'
        const seq = tx++
        const result = await subtle.encrypt(params(direction, seq), keys[direction], bytes(canonical(payload)))
        return { session, direction, seq, ciphertext: b64(result) }
      } catch {
        closed = true
        throw new Refusal('SEAL_FAILED')
      }
    },
    async open(frame) {
      insist(!closed, 'CHANNEL_CLOSED')
      try {
        exact(frame, ['session', 'direction', 'seq', 'ciphertext'])
        const direction = isClient ? 'response' : 'request'
        insist(frame.direction === direction && frame.session === session && frame.seq === rx)
        const raw = await subtle.decrypt(params(direction, rx++), keys[direction], un64(frame.ciphertext))
        return parseWire(decode(raw))
      } catch {
        closed = true
        throw new Refusal('FRAME_REJECTED')
      }
    }
  }
}
