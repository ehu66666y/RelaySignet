import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bytes, canonical, digest, parseWire, random, un64 } from '../src/core/codec.mjs'
import { calculate, rate, reconcile } from '../src/core/billing.mjs'
import { runLab, readFrames } from '../src/lab/run.mjs'
import { scenarios, cases } from '../src/lab/corpus.mjs'
import { issueFixture } from '../src/lab/authority.mjs'
import { benchmark } from '../src/lab/benchmark.mjs'
import { parseSyntheticSse } from '../src/lab/upstream.mjs'
import { checkMeter, createStation } from '../src/lab/station.mjs'
import { inspectCapacity, PROFILE, verifySession, verifyPolicy } from '../src/protocol/policy.mjs'
import { endpoint, newSigner, publicKey, signed, verifySigned } from '../src/protocol/crypto.mjs'
import { verifyBundle, publicReport } from '../src/protocol/receipt.mjs'

const refusedBefore = {
  'no-hardware': 'NO_ISOLATION', capacity: 'NO_CAPACITY', debug: 'DEBUG_OR_WRONG_PLATFORM',
  expired: 'ATTESTATION_EXPIRED', revoked: 'REVOKED', 'old-policy': 'POLICY_ROLLBACK',
  'wrong-key': 'KEY_BINDING', 'wrong-nonce': 'CHALLENGE_MISMATCH', 'unknown-module': 'MEASUREMENT_MISMATCH',
  'unknown-field': 'UNSUPPORTED_FIELD', 'node-switch': 'KEY_BINDING'
}
const refusedAfter = {
  'damaged-stream': 'FRAME_REJECTED', replay: 'FRAME_REJECTED', truncated: 'STREAM_INCOMPLETE',
  'wrong-request': 'REQUEST_MISMATCH', 'bad-signature': 'RECEIPT_SIGNATURE', 'wrong-route': 'ROUTE_MISMATCH',
  'tool-output': 'UPSTREAM_REJECTED', 'upstream-error': 'UPSTREAM_REJECTED'
}
const verifiedCases = {
  normal: v => v.model === 'match' && v.billing.status === 'match' && v.parameters === 'match',
  alias: v => v.model === 'different' && v.models.requested === v.models.displayed &&
    v.models.upstream !== v.models.displayed && v.behavior === 'match',
  inject: v => v.changed.includes('system') && v.changed.includes('context'),
  shorten: v => v.changed.includes('shortened') && v.context.sent < v.context.requested,
  downgrade: v => v.changed.includes('reasoning') && v.reasoning.sent === 'low',
  overcharge: v => v.billing.status === 'over' && v.billing.delta === 25,
  'missing-usage': v => v.billing.expected === null && v.billing.debit === 250 && v.billing.status === 'unknown',
  'missing-debit': v => v.billing.debit === null && v.billing.status === 'unknown',
  'missing-model': v => v.model === 'unknown', 'wrong-answer': v => v.model === 'match' && v.behavior === 'different'
}

for (const scenario of Object.keys(scenarios)) {
  test('lab / ' + scenario, async () => {
    const result = await runLab({ scenario, sample: 'code' })
    if (Object.hasOwn(verifiedCases, scenario)) {
      assert.equal(result.ok, true)
      assert(verifiedCases[scenario](result.verified))
      assert.equal(result.verified.privacy, 'no-real-route')
      assert.equal(result.verified.origin, 'simulator')
      assert.equal(result.sealedRequests, 1)
      return
    }
    assert.equal(result.ok, false)
    assert.equal(result.code, refusedBefore[scenario] ?? refusedAfter[scenario])
    assert.equal(result.sealedRequests, Object.hasOwn(refusedBefore, scenario) ? 0 : 1)
    assert(!Object.hasOwn(result, 'bundle'))
    assert(!Object.hasOwn(result, 'verified'))
    assert.doesNotMatch(JSON.stringify(result), /synthetic-tool-secret|synthetic-private-error|4-14-2/u)
  })
}

test('unknown, custom or inherited lab data is rejected before dispatch', async () => {
  for (const extra of ['text', 'endpoint', 'body', 'account', 'role', 'attachment', 'tier', 'skipAttestation']) {
    await assert.rejects(runLab({ scenario: 'normal', sample: 'code', [extra]: 'never-send' }), { code: 'LAB_IDS_ONLY' })
  }
  for (const sample of ['__proto__', 'constructor', 'toString', ['code'], null, 'arbitrary']) {
    await assert.rejects(runLab({ scenario: 'normal', sample }), { code: 'LAB_IDS_ONLY' })
  }
})

test('offline replay binds local expectations and resists field edits', async () => {
  const { bundle, checkpoint, verified } = await runLab()
  assert.deepEqual(await verifyBundle(bundle, checkpoint, Date.now() + 7 * 86400000), verified)
  const other = await runLab()
  await assert.rejects(verifyBundle(bundle, undefined))
  await assert.rejects(verifyBundle(bundle, other.checkpoint))
  await assert.rejects(verifyBundle(bundle, checkpoint, 10), { code: 'CLOCK_MISMATCH' })
  for (const edit of [
    b => { b.root = checkpoint.trust.root },
    b => { b.chunks[0] = 'not signed' }, b => { b.chunks.reverse() }, b => { b.chunks.pop() },
    b => { b.release.body.profile.fallback = true }, b => { b.release.body.profile.modules.push('logger') },
    b => { b.evidence.body.debug = true }, b => { b.quote.body.rate.input = 0 },
    b => { b.receipt.body.usage.input++ }, b => { b.receipt.body.forwarded.context[0].role = 'assistant' },
    b => { b.receipt.body.displayModel = 'alias' }, b => { b.receipt.signature = random(64) },
    b => { b.settlement.body.debit++ }, b => { b.settlement = other.bundle.settlement },
    b => { b.receipt.body.destination = 'https://other.invalid' }
  ]) {
    const tampered = structuredClone(bundle)
    edit(tampered)
    await assert.rejects(verifyBundle(tampered, checkpoint))
  }
  for (const edit of [
    c => { c.client.id = random(16) }, c => { c.client.sample = 'chinese' }, c => { c.client.session = random() },
    c => { c.client.hello.challenge = random() }, c => { c.client.requestHash = random() },
    c => { c.client.responseHash = random() }, c => { c.trust.minimumRevision++ },
    c => { c.trust.revokedKeys.push(bundle.evidence.body.signingKey) },
    c => { c.trust.revokedKeys.push(bundle.release.body.attester) },
    c => { c.trust.revokedVersions.push(PROFILE.version) }
  ]) {
    const local = structuredClone(checkpoint)
    edit(local)
    await assert.rejects(verifyBundle(bundle, local))
  }
})

test('default shared report is a strict enumeration, excluding prompts, IDs, timestamps and answers', async () => {
  const { verified } = await runLab()
  const share = publicReport(verified)
  assert.deepEqual(Object.keys(share), ['kind', 'evidence', 'mode', 'privacy', 'origin', 'model', 'parameters', 'behavior', 'billing'])
  for (const value of [verified.id, verified.session, verified.verifiedAt, verified.answer, verified.models.upstream]) {
    assert(!JSON.stringify(share).includes(value))
  }
  assert.equal(publicReport({ model: 'test-secret', billing: { status: 'test-secret' } }).model, 'unknown')
})

test('policy signatures cannot cross contexts or outlive the stated lifetime', async () => {
  const now = Date.now()
  const f = await issueFixture('normal', now)
  const key = await newSigner()
  const statement = await signed(key, 'quote', { x: 1 })
  await assert.rejects(verifySigned(await publicKey(key), 'receipt', statement, 'CROSS_CONTEXT'), { code: 'CROSS_CONTEXT' })
  await assert.rejects(verifyPolicy(f.trust, f.release, f.release.body.validTo), { code: 'POLICY_EXPIRED' })
  for (const at of [now - 1, f.evidence.body.expiresAt, now + 70000]) {
    await assert.rejects(verifySession(f.trust, f.release, f.evidence, f.hello, at), { code: 'ATTESTATION_EXPIRED' })
  }
  const other = await issueFixture('normal', now)
  await assert.rejects(verifySession(f.trust, f.release, other.evidence, f.hello, now))
})

test('capacity estimates never override admission and cannot encode per-tier scope', () => {
  const machine = { cpu: 8, memoryMiB: 1024, isolation: true, attester: true }
  assert.equal(inspectCapacity(machine).slots, 2)
  for (const patch of [{ cpu: 1 }, { memoryMiB: 511 }, { attester: false }, { isolation: false },
    { tier: 'free' }, { tier: 'paid' }, { exceptions: [] }, { customer: 12 }, { cpu: 1.5 }]) {
    assert.throws(() => inspectCapacity({ ...machine, ...patch }))
  }
})

test('channel is single request, directional, bound to session, and permanently closed after failure', async () => {
  const f = await issueFixture('normal', Date.now())
  const a = await endpoint('client', f.client, f.evidence)
  const b = await endpoint('worker', f.worker, f.evidence)
  const frame = await a.seal({ text: 'synthetic-marker' })
  assert(!JSON.stringify(frame).includes('synthetic-marker'))
  assert.deepEqual(await b.open(frame), { text: 'synthetic-marker' })
  await assert.rejects(b.open(frame), { code: 'FRAME_REJECTED' })
  await assert.rejects(b.open(frame), { code: 'CHANNEL_CLOSED' })
  await assert.rejects(a.seal({}), { code: 'SEAL_FAILED' })
  const other = await issueFixture('normal', Date.now())
  await assert.rejects(endpoint('client', other.client, f.evidence), { code: 'KEY_BINDING' })
  const c = await endpoint('client', other.client, other.evidence)
  await assert.rejects(c.open(frame), { code: 'FRAME_REJECTED' })
})

test('no records can follow stream end and no second reservation can be made', async () => {
  const channel = { open: async x => x }
  await assert.rejects(readFrames(channel, [{ type: 'delta', text: 'a' }, { type: 'end', receipt: {} },
    { type: 'delta', text: 'b' }]), { code: 'STREAM_INCOMPLETE' })
  const s = createStation(await newSigner(), random(16), random(), 'normal')
  await s.reserve()
  await assert.rejects(s.reserve(), { code: 'SESSION_CONSUMED' })
})

test('strict synthetic SSE handles split UTF-8, rejects partial or foreign events', () => {
  const sse = [
    { type: 'response.created', model: 'example' },
    { type: 'response.output_text.delta', delta: '文' },
    { type: 'response.completed', usage: null }
  ].map(x => 'data: ' + canonical(x) + '\n\n').join('')
  const raw = bytes(sse)
  for (let i = 0; i <= raw.length; i++) {
    assert.deepEqual(parseSyntheticSse([raw.slice(0, i), raw.slice(i)]).chunks, ['文'])
  }
  for (const bad of [sse.slice(0, -1), sse + sse, sse.replace('delta', 'tool'),
    sse.replace('created', 'unknown'), sse.replace('completed', 'created')]) {
    assert.throws(() => parseSyntheticSse([bytes(bad)]), { code: 'UPSTREAM_REJECTED' })
  }
  assert.throws(() => parseSyntheticSse([Uint8Array.of(255)]), { code: 'UPSTREAM_REJECTED' })
})

test('integer quotes distinguish zeros from unknown and prevent cached input double counting', () => {
  const usage = { input: 100, cachedInput: 75, output: 2 }
  assert.equal(calculate(usage, rate), 141)
  assert.equal(reconcile(usage, rate, 0).status, 'under')
  assert.equal(reconcile(null, rate, 0).status, 'unknown')
  assert.equal(reconcile({ ...usage, cachedInput: null }, rate, 0).status, 'unknown')
  assert.equal(reconcile(usage, null, 0).status, 'unknown')
  for (const bad of [{ input: -1 }, { input: 1.5 }, { output: 100000000 }, { cachedInput: 101 }, { tool: 1 }]) {
    assert.throws(() => calculate({ ...usage, ...bad }, rate))
  }
  assert.throws(() => reconcile(usage, rate, -1))
  const meter = { session: random(), id: random(16), receiptHash: random(), usage }
  assert.equal(checkMeter(meter, meter.id, meter.session), 141)
  assert.throws(() => checkMeter({ ...meter, leaked: 'marker' }, meter.id, meter.session))
  assert.throws(() => checkMeter({ ...meter, usage: { ...usage, error: 'marker' } }, meter.id, meter.session))
})

test('canonical encoding rejects ambiguous wire representations', async () => {
  assert.equal(await digest({ b: 1, a: 2 }), await digest({ a: 2, b: 1 }))
  for (const bad of ['{"x":1,"x":1}', '{"a":1, "b":2}', '{"__proto__":1}', '1.1', '1e2', '-0',
    '1e999', '{"a":"\\ud800"}', '[1,2,]', '['.repeat(32) + ']'.repeat(32)]) assert.throws(() => parseWire(bad))
  for (const value of [undefined, NaN, -0, 0.1, new Date(), Array(4)]) assert.throws(() => canonical(value))
  for (const bad of ['a', 'YmE=', 'YQ==', 'YQ/', 'YR']) assert.throws(() => un64(bad))
})

test('synthetic budget and controls cannot spend real credits or hide a substituted model', async () => {
  const zero = await benchmark({ scenario: 'normal', budgetMicros: 8191, rounds: 1 })
  assert.equal(zero.completed, 0)
  assert.equal(zero.stoppedForBudget, true)
  const baseline = await benchmark()
  assert.equal(baseline.answerMatches, Object.keys(cases).length)
  assert.equal(baseline.actualCostMicros, 0)
  assert.equal(baseline.networkCalls, 0)
  const alias = await benchmark({ scenario: 'alias', budgetMicros: 50000, rounds: 1 })
  assert.equal(alias.modelMatches, 0)
  assert.equal(alias.answerMatches, 5)
  const changed = await benchmark({ scenario: 'wrong-answer', budgetMicros: 50000, rounds: 1 })
  assert.equal(changed.answerMatches, 0)
  assert.equal(changed.modelMatches, 5)
  await assert.rejects(benchmark({ scenario: 'normal', budgetMicros: -1, rounds: 1 }))
})
