import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { canonical, random } from '../src/core/codec.mjs'
import { historyLimit, monitor } from '../src/alerts/monitor.mjs'
import { issuer, maxSkew, pin, protocol, readPin, silenceLimit } from '../src/alerts/protocol.mjs'

function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const trust = pin(publicKey, random(16))
  let now = 1800000000000
  const inbox = monitor(trust, { clock: () => now, wall: () => now })
  const issue = issuer(privateKey, trust.channel, inbox.session)
  const ref = random(16)
  return {
    trust, inbox, privateKey, ref,
    digest: () => inbox.snapshot(),
    advance(ms) { now += ms; inbox.check() },
    event(operation = 'pulse', delay = 0) {
      return issue(operation, operation === 'pulse' ? null : ref, now - delay, now)
    },
    unsignedTimes: (offset, signer = issue) => signer('pulse', null, undefined, now + offset),
    // Deliberately bypass the trusted builder for hostile but correctly signed bodies.
    forge(body) {
      const bytes = Buffer.from(protocol + '\n' + canonical(body))
      return { body, signature: sign(null, bytes, privateKey).toString('base64url') }
    }
  }
}

test('independent observer public key, channel and session are all mandatory', () => {
  const x = fixture()
  assert.equal(readPin(x.trust).asymmetricKeyType, 'ed25519')
  assert.throws(() => readPin({ ...x.trust, privateKey: 'forbidden' }))
  assert.throws(() => readPin({ ...x.trust, key: Buffer.alloc(32).toString('base64url') }))
  assert.throws(() => readPin({ ...x.trust, key: x.trust.key + '=' }))
  assert.throws(() => readPin({ ...x.trust, channel: random() }))
  assert.throws(() => pin(x.privateKey, x.trust.channel))
  assert.throws(() => issuer(readPin(x.trust), x.trust.channel, x.inbox.session))
  const bad = fixture()
  const signer = issuer(bad.privateKey, x.trust.channel, x.inbox.session)
  assert.throws(() => x.inbox.accept(x.unsignedTimes(0, signer)), /OBSERVER_SIGNATURE/u)
  const valid = x.event('plaintext-export')
  for (const wrong of [{ channel: random(16) }, { session: random() }]) {
    assert.throws(() => x.inbox.accept(x.forge({ ...valid.body, ...wrong })), /OBSERVER_SCOPE/u)
  }
  const restarted = monitor(x.trust)
  assert.throws(() => restarted.accept(valid), /OBSERVER_SCOPE/u)
  assert.equal(x.digest().state, 'waiting')
  assert.equal(x.digest().latest, 0)
  x.inbox.accept(valid)
  assert.equal(x.digest().rows[0].operation, 'plaintext-export')
})

test('no free-form data, unknown events, unbound references, changed operations or stale statements', () => {
  const x = fixture()
  const packet = x.event('access-requested')
  const secret = 'nonpublic-synthetic-note'
  assert.throws(() => x.inbox.accept({ ...packet, extra: secret }))
  assert.throws(() => x.inbox.accept({ ...packet, body: { ...packet.body, operation: 'plaintext-read' } }),
    /OBSERVER_SIGNATURE/u)
  for (const change of [
    { details: secret }, { operation: 'read-anything' }, { operation: 'pulse' },
    { request: secret }, { request: null }, { seq: 0 }, { seq: 2 }, { kind: 'other' },
    { occurredAt: packet.body.issuedAt + 1 }, { previous: random() }
  ]) assert.throws(() => x.inbox.accept(x.forge({ ...packet.body, ...change })))
  assert.throws(() => x.inbox.accept(x.unsignedTimes(maxSkew + 1)), /STALE_OBSERVATION/u)
  assert.throws(() => x.inbox.accept(x.unsignedTimes(-maxSkew - 1)), /STALE_OBSERVATION/u)
  assert.throws(() => x.event('pulse', 1), /BAD_PULSE/u)
  assert.equal(x.digest().latest, 0)
  assert.equal(x.digest().gap, false)
  x.inbox.accept(packet)
  assert(!JSON.stringify(x.digest()).includes(secret))
  assert(!JSON.stringify(x.digest()).includes(x.ref))
  assert.equal(x.digest().rows[0].ref, x.ref.slice(0, 10))
})

test('signed requests, denials, ciphertext and plaintext have distinct semantics and successful ack is monotonic', () => {
  const x = fixture()
  const messages = []
  const stop = x.inbox.listen(s => messages.push(s))
  const types = ['access-requested', 'access-denied', 'ciphertext-export', 'plaintext-read', 'plaintext-export']
  for (const type of types) x.inbox.accept(x.event(type, 60000))
  assert.equal(messages.length, types.length)
  assert.deepEqual(x.digest().rows.map(r => r.operation).reverse(), types)
  assert.equal(x.digest().rows[0].receivedAt - x.digest().rows[0].occurredAt, 60000)
  assert.deepEqual(x.digest().risks, types.slice(2))
  const ack = through => x.inbox.acknowledge({ session: x.inbox.session, through })
  assert.throws(() => x.inbox.acknowledge({ session: random(), through: 5 }))
  assert.throws(() => ack(6))
  assert.throws(() => ack(0))
  ack(3)
  ack(1)
  assert.equal(x.digest().seen, 3)
  assert.deepEqual(x.digest().risks, types.slice(3))
  stop()
  ack(5)
  assert.equal(messages.length, 6)
  assert.deepEqual(x.digest().risks, [])
})

test('a missing link cannot suppress later export, late delivery adds the missing warning once', () => {
  const x = fixture()
  const first = x.event('plaintext-read')
  const next = x.event('ciphertext-export')
  x.inbox.accept(next)
  assert.equal(x.digest().gap, true)
  assert.deepEqual(x.digest().rows.map(row => row.operation), ['ciphertext-export', 'sequence-gap'])
  x.advance(silenceLimit)
  assert(x.inbox.accept(first))
  assert.equal(x.digest().state, 'silent')
  assert.equal(x.digest().rows[0].operation, 'plaintext-read')
  assert.equal(x.inbox.accept(first), false)
  assert.equal(x.inbox.accept(next), false)
  assert.equal(x.digest().latest, 4)
  x.inbox.accept(x.event())
  assert.equal(x.digest().state, 'active')
  assert.equal(x.digest().gap, true)
  const events = []
  x.inbox.listen(s => events.push(s))
  x.inbox.accept(x.event())
  assert.equal(events.length, 0)
})

test('inconsistent signed branches and broken digests leave visible, sticky discontinuity', () => {
  const x = fixture()
  const first = x.event('access-requested')
  x.inbox.accept(first)
  const conflict = x.forge({ ...first.body, operation: 'access-denied' })
  assert.throws(() => x.inbox.accept(conflict), /OBSERVER_CONFLICT/u)
  assert.equal(x.digest().rows[0].operation, 'sequence-gap')
  assert.equal(x.digest().latest, 2)
  const y = fixture()
  y.inbox.accept(y.event())
  const later = y.event('plaintext-export')
  y.inbox.accept(y.forge({ ...later.body, previous: random() }))
  assert.deepEqual(y.digest().rows.map(r => r.operation), ['plaintext-export', 'sequence-gap'])
})

test('fresh heartbeat is required, replays and acks cannot restore liveness', () => {
  const x = fixture()
  x.advance(silenceLimit - 1)
  assert.equal(x.digest().state, 'waiting')
  x.advance(1)
  assert.equal(x.digest().state, 'silent')
  assert.equal(x.digest().latest, 1)
  const beat = x.event()
  x.inbox.accept(beat)
  x.advance(silenceLimit - 1)
  assert.equal(x.digest().state, 'active')
  assert.equal(x.inbox.accept(beat), false)
  x.advance(1)
  x.advance(25000)
  assert.equal(x.inbox.accept(beat), false)
  assert.equal(x.digest().state, 'silent')
  assert.equal(x.digest().latest, 2)
  x.inbox.acknowledge({ session: x.inbox.session, through: 2 })
  assert.equal(x.digest().state, 'silent')
  x.inbox.accept(x.event('ciphertext-export'))
  assert.equal(x.digest().state, 'active')
  assert.equal(x.digest().latest, 3)
})

test('a delayed in-window export can warn without reassuring the user about source liveness', () => {
  const x = fixture()
  const old = x.event('ciphertext-export')
  x.advance(silenceLimit + 1)
  x.inbox.accept(old)
  assert.equal(x.digest().state, 'silent')
  assert.deepEqual(x.digest().rows.map(e => e.operation), ['ciphertext-export', 'source-silent'])
  x.inbox.accept(x.event())
  assert.equal(x.digest().state, 'active')
  const delayed = x.event()
  x.advance(10000)
  x.inbox.accept(delayed)
  x.advance(2001)
  assert.equal(x.digest().state, 'silent')
})

test('bounded inbox retains exposure flags through a flood of denials and stale acknowledgement', () => {
  const x = fixture()
  const first = x.event('plaintext-read')
  x.inbox.accept(first)
  x.inbox.accept(x.event('ciphertext-export'))
  for (let i = 0; i < historyLimit; i++) x.inbox.accept(x.event('access-denied'))
  assert.equal(x.digest().rows.length, historyLimit)
  assert.equal(x.digest().dropped, 2)
  assert.deepEqual(x.digest().risks, ['plaintext-read', 'ciphertext-export'])
  assert.throws(() => x.inbox.accept(first), /OLD_OBSERVATION/u)
  x.inbox.acknowledge({ session: x.inbox.session, through: 1 })
  assert.equal(x.digest().dropped, 1)
  assert.deepEqual(x.digest().risks, ['ciphertext-export'])
  const cursor = x.digest().latest
  x.inbox.accept(x.event('plaintext-export'))
  x.inbox.acknowledge({ session: x.inbox.session, through: cursor })
  assert.equal(x.digest().dropped, 0)
  assert.deepEqual(x.digest().risks, ['plaintext-export'])
  assert.equal(x.digest().latest - x.digest().seen, 1)
})
