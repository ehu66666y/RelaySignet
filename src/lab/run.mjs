import { digest, exact, fixed, insist, random, safeCode } from '../core/codec.mjs'
import { endpoint } from '../protocol/crypto.mjs'
import { inspectCapacity, LAB, verifySession } from '../protocol/policy.mjs'
import { checkQuote, verifyBundle } from '../protocol/receipt.mjs'
import { issueFixture } from './authority.mjs'
import { corpusVersion, labSelection, requestFor } from './corpus.mjs'
import { createStation } from './station.mjs'
import { createLabWorker } from './worker.mjs'

export async function readFrames(channel, frames) {
  const chunks = []
  let receipt
  for (const frame of frames) {
    insist(!receipt, 'STREAM_INCOMPLETE')
    const record = await channel.open(frame)
    if (record.type === 'delta') {
      exact(record, ['type', 'text'])
      insist(typeof record.text === 'string' && record.text.length <= 512, 'STREAM_INCOMPLETE')
      chunks.push(record.text)
    } else {
      exact(record, ['type', 'receipt'])
      insist(record.type === 'end', 'STREAM_INCOMPLETE')
      receipt = record.receipt
    }
  }
  insist(receipt && chunks.length, 'STREAM_INCOMPLETE')
  return { chunks, receipt }
}

// No transport URL, prompt, ledger amount, account or policy override is an
// input to this public entry point. Templates are resolved after preflight.
export async function runLab(selection = { scenario: 'normal', sample: 'code' }) {
  return runWithStation(selection, (station, worker, frame) => station.forward(frame, worker))
}

// Adapter hooks see the synthetic transport only. No private ingress calls this.
export async function runWithStation(selection, transport) {
  const options = fixed(labSelection(selection))
  const { scenario, sample } = options
  const trace = []
  let sealedRequests = 0
  let channel
  try {
    inspectCapacity({
      isolation: scenario !== 'no-hardware', attester: true, cpu: 4,
      memoryMiB: scenario === 'capacity' ? 128 : 2048
    })
    trace.push('capacity')
    const fixture = await issueFixture(scenario, Date.now())
    const { trust, release, hello, evidence } = fixture
    const { session, policy } = await verifySession(trust, release, evidence, hello, Date.now())
    trace.push('attestation')
    const id = random(16)
    const station = createStation(fixture.ledger, id, session, scenario)
    const quote = await station.reserve()
    await checkQuote(quote, policy, session, id)
    const quoteHash = await digest(quote)
    trace.push('quote')
    const worker = await createLabWorker(fixture, options, id, quoteHash)
    channel = await endpoint('client', fixture.client, evidence)
    const current = scenario === 'node-switch' ? { ...hello, serverKey: random() } : hello
    const binding = await verifySession(trust, release, evidence, current, Date.now())
    insist(binding.session === channel.session, 'KEY_BINDING')
    const request = requestFor(sample)
    if (scenario === 'unknown-field') request.unreviewed = true
    exact(request, ['model', 'reasoning', 'maxOutput', 'store', 'stream', 'messages'])
    const payload = { id, session, request, quoteHash, corpusVersion }
    const requestHash = await digest(payload)
    const frame = await channel.seal(payload)
    insist(Date.now() < binding.body.expiresAt, 'ATTESTATION_EXPIRED')
    sealedRequests++
    trace.push('sealed')
    const { frames, settlement } = await transport(station, worker, frame)
    const { chunks, receipt } = await readFrames(channel, frames)
    trace.push('returned')
    const responseHash = await digest({ session, id, chunks, finish: 'stop' })
    const checkpoint = {
      kind: 'relaysignet.local-checkpoint.v1', trust,
      client: { hello, id, session, sample, requestHash, quoteHash, responseHash, receivedAt: Date.now() }
    }
    const bundle = { kind: 'relaysignet.lab.bundle.v1', release, evidence, quote, receipt, settlement, chunks }
    const verified = await verifyBundle(bundle, checkpoint)
    trace.push('verified')
    return { ok: true, mode: LAB, trace, sealedRequests, verified, bundle, checkpoint }
  } catch (error) {
    return { ok: false, mode: LAB, trace, sealedRequests, code: safeCode(error) }
  } finally { channel?.close() }
}
