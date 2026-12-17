// Independent observer protocol. Never reuse a station receipt or laboratory
// attestation key. A pinned signature authenticates a statement, not coverage.
import { createHash, createPublicKey, sign, verify } from 'node:crypto'
import { canonical, exact, insist, integer, un64 } from '../core/codec.mjs'

export const operations = Object.freeze([
  'pulse', 'access-requested', 'access-denied', 'plaintext-read', 'ciphertext-export', 'plaintext-export'
])
export const protocol = 'relaysignet.observation.v1'
export const maxSkew = 30000
export const pulseInterval = 3000
export const silenceLimit = 12000
export const hash = value => createHash('sha256').update(canonical(value)).digest('base64url')
const input = body => Buffer.from(protocol + '\n' + canonical(body))

export function pin(publicKey, channel) {
  insist(publicKey.type === 'public' && publicKey.asymmetricKeyType === 'ed25519', 'OBSERVER_KEY')
  un64(channel, 16)
  return { kind: 'relaysignet.observer.v1', channel, key: publicKey.export({ format: 'jwk' }).x }
}

export function readPin(trust) {
  exact(trust, ['kind', 'channel', 'key'], 'OBSERVER_KEY')
  insist(trust.kind === 'relaysignet.observer.v1' && un64(trust.key, 32).some(b => b), 'OBSERVER_KEY')
  un64(trust.channel, 16)
  return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: trust.key }, format: 'jwk' })
}

export function validate(body) {
  exact(body, ['kind', 'channel', 'session', 'seq', 'previous', 'issuedAt', 'occurredAt', 'operation', 'request'])
  insist(body.kind === protocol && operations.includes(body.operation), 'BAD_OBSERVATION')
  un64(body.session, 32)
  un64(body.channel, 16)
  integer(body.seq, 1)
  integer(body.issuedAt, 1)
  integer(body.occurredAt, 1, body.issuedAt)
  if (body.seq === 1) insist(body.previous === null, 'BAD_OBSERVATION')
  else un64(body.previous, 32)
  if (body.operation === 'pulse') {
    insist(body.request === null && body.issuedAt === body.occurredAt, 'BAD_PULSE')
  } else un64(body.request, 16)
  return body
}

export function authenticate(key, packet) {
  exact(packet, ['body', 'signature'], 'OBSERVER_SIGNATURE')
  const body = validate(packet.body)
  const signature = un64(packet.signature, 64)
  insist(verify(null, input(body), key, signature), 'OBSERVER_SIGNATURE')
  return body
}

// Use in an independently controlled collector. Serialize delivery per
// session. Persist pending actions at the collector if delivery must survive
// process restarts. Network credentials and plaintext never belong in events.
export function issuer(privateKey, channel, session) {
  insist(privateKey.type === 'private' && privateKey.asymmetricKeyType === 'ed25519', 'OBSERVER_KEY')
  un64(session, 32)
  un64(channel, 16)
  let seq = 0
  let previous = null
  return (operation, request = null, occurredAt, issuedAt = Date.now()) => {
    const body = validate({ kind: protocol, channel, session, seq: seq + 1, previous,
      issuedAt, occurredAt: occurredAt ?? issuedAt, operation, request })
    const packet = { body, signature: sign(null, input(body), privateKey).toString('base64url') }
    previous = hash(packet)
    seq++
    return packet
  }
}
