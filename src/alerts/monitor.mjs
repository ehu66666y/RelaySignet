import { performance } from 'node:perf_hooks'
import { exact, insist, integer, random } from '../core/codec.mjs'
import { authenticate, hash, maxSkew, readPin, silenceLimit } from './protocol.mjs'

export const historyLimit = 64

// One monitor belongs to one local client and exactly one observer channel.
// The listener sees only bounded, typed metadata. All mutation is synchronous.
export function monitor(trust, { demo = false, lab = false, wall = Date.now, clock = () => performance.now() } = {}) {
  const key = readPin(trust)
  const session = random()
  const channel = trust.channel
  const source = hash(trust).slice(0, 12)
  const rows = []
  const recent = new Map()
  const exposures = new Map()
  const listeners = new Set()
  let latest = 0
  let seen = 0
  let state = demo && !lab ? 'idle' : 'waiting'
  let lastBeat = clock()
  let seq = 0
  let previous = null
  let gap = false
  let dropped = 0

  function snapshot() {
    const risks = [...exposures].filter(([, id]) => id > seen).map(([operation]) => operation)
    return { session, demo, lab, source, state, gap, latest, seen, dropped, risks, rows: rows.slice() }
  }
  function changed() {
    for (const receive of listeners) receive(snapshot())
  }
  function record(operation, occurredAt, request = null, serial = null) {
    rows.unshift(Object.freeze({ id: ++latest, operation, occurredAt, receivedAt: wall(),
      ref: request?.slice(0, 10) ?? null, serial }))
    // Keep severity visible even if a flood of lower-risk events evicts it.
    if (['plaintext-read', 'plaintext-export', 'ciphertext-export'].includes(operation)) {
      exposures.set(operation, latest)
    }
    if (rows.length > historyLimit) {
      const oldest = rows.pop()
      if (oldest.id > seen) dropped++
    }
  }
  function check() {
    if (state !== 'idle' && state !== 'silent' && clock() - lastBeat >= silenceLimit) {
      state = 'silent'
      record('source-silent', wall())
      changed()
    }
  }
  function lost() {
    if (!gap) {
      gap = true
      record('sequence-gap', wall())
    }
  }
  function accept(packet) {
    const body = authenticate(key, packet)
    insist(body.channel === channel && body.session === session, 'OBSERVER_SCOPE')
    const fingerprint = hash(packet)
    // Duplicate delivery cannot clear silence, move the cursor or re-alert.
    if (recent.has(body.seq)) {
      if (recent.get(body.seq) === fingerprint) return false
      if (!gap) { lost(); changed() }
      insist(false, 'OBSERVER_CONFLICT')
    }
    const age = wall() - body.issuedAt
    insist(Math.abs(age) <= maxSkew, 'STALE_OBSERVATION')
    insist(body.seq > seq - historyLimit, 'OLD_OBSERVATION')
    recent.set(body.seq, fingerprint)
    if (body.seq < seq) {
      // Fill a previously reported hole without rolling back the head, hiding
      // the discontinuity or using old packets as a new heartbeat.
      if (body.operation !== 'pulse') {
        record(body.operation, body.occurredAt, body.request, body.seq)
        changed()
      }
      return true
    }
    // A valid later warning must remain visible even if a prior link was lost.
    const beforeGap = gap
    if (body.seq !== seq + 1 || body.previous !== previous) lost()
    const before = state
    // An in-window but delayed signature can be useful evidence of access.
    // It must not grant a second 12-second lease on a dead source.
    if (age < silenceLimit) {
      state = 'active'
      lastBeat = clock() - Math.max(0, age)
    } else if (state !== 'silent') {
      state = 'silent'
      record('source-silent', wall())
    }
    seq = body.seq
    for (const n of recent.keys()) if (n <= seq - historyLimit) recent.delete(n)
    previous = fingerprint
    if (body.operation !== 'pulse') {
      record(body.operation, body.occurredAt, body.request, body.seq)
    }
    if (before !== state || body.operation !== 'pulse' || gap !== beforeGap) changed()
    return true
  }
  function acknowledge(value) {
    exact(value, ['session', 'through'])
    insist(value.session === session, 'OBSERVER_SCOPE')
    integer(value.through, 1, latest)
    if (value.through > seen) {
      const evicted = Math.max(0, latest - historyLimit)
      seen = value.through
      dropped = Math.max(0, evicted - seen)
      changed()
    }
  }
  return {
    session, snapshot, check, accept, acknowledge,
    listen(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    }
  }
}
