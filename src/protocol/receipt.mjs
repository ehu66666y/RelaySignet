import { canonical, digest, exact, fixed, insist, integer, un64 } from '../core/codec.mjs'
import { reconcile, rate } from '../core/billing.mjs'
import { cases, corpusVersion, requestFor } from '../lab/corpus.mjs'
import { verifySigned } from './crypto.mjs'
import { LAB, ROUTE, verifyReceiptSession } from './policy.mjs'

export async function describe(request) {
  const { messages, ...parameters } = request
  const context = await Promise.all(messages.map(async item => ({
    role: item.role, hash: await digest(item)
  })))
  return { ...parameters, context }
}

export function differences(before, after) {
  exact(after, ['model', 'reasoning', 'maxOutput', 'store', 'stream', 'context'])
  const changed = []
  for (const field of ['model', 'reasoning', 'maxOutput', 'store', 'stream']) {
    if (before[field] !== after[field]) changed.push(field)
  }
  insist(Array.isArray(after.context) && after.context.length <= 16)
  for (const entry of after.context) {
    exact(entry, ['role', 'hash'])
    insist(['system', 'user', 'assistant'].includes(entry.role))
    un64(entry.hash, 32)
  }
  const systems = ctx => ctx.filter(row => row.role === 'system')
  if (canonical(systems(before.context)) !== canonical(systems(after.context))) changed.push('system')
  if (after.context.length < before.context.length) changed.push('shortened')
  if (canonical(before.context) !== canonical(after.context)) changed.push('context')
  return changed
}

export async function checkQuote(statement, policy, session, id) {
  const quote = await verifySigned(policy.ledger, 'quote', statement, 'QUOTE_SIGNATURE')
  exact(quote, ['session', 'id', 'rate'])
  insist(quote.session === session && quote.id === id && canonical(quote.rate) === canonical(rate), 'QUOTE_MISMATCH')
  return quote
}

export async function verifyBundle(input, local, now = Date.now()) {
  // Snapshot both inputs before asynchronous checks to prevent accidental mutation.
  const bundle = fixed(structuredClone(input))
  const pinned = fixed(structuredClone(local))
  exact(pinned, ['kind', 'trust', 'client'], 'TRUST_REQUIRED')
  insist(pinned.kind === 'relaysignet.local-checkpoint.v1', 'TRUST_REQUIRED')
  exact(bundle, ['kind', 'release', 'evidence', 'quote', 'receipt', 'settlement', 'chunks'])
  insist(bundle.kind === 'relaysignet.lab.bundle.v1', 'NOT_A_LAB_RECEIPT')
  const { trust, client } = pinned
  exact(client, ['hello', 'session', 'id', 'sample', 'requestHash', 'quoteHash', 'receivedAt', 'responseHash'])
  un64(client.id, 16)
  insist(integer(client.receivedAt) <= integer(now), 'CLOCK_MISMATCH')
  const { policy, body, session } = await verifyReceiptSession(trust, bundle.release, bundle.evidence,
    client.hello, client.receivedAt)
  insist(session === client.session, 'SESSION_MISMATCH')
  const id = client.id
  const quote = await checkQuote(bundle.quote, policy, session, id)
  const request = requestFor(client.sample)
  const quoteHash = await digest(bundle.quote)
  const requestHash = await digest({ session, id, request, quoteHash, corpusVersion })
  const receipt = await verifySigned(body.signingKey, 'receipt', bundle.receipt, 'RECEIPT_SIGNATURE')
  exact(receipt, ['mode', 'session', 'id', 'requestHash', 'quoteHash', 'forwarded', 'destination',
    'upstreamModel', 'displayModel', 'conversion', 'responseHash', 'frameCount', 'finish', 'usage', 'completedAt'])
  insist(receipt.mode === LAB && receipt.session === session && receipt.id === id &&
    requestHash === client.requestHash && requestHash === receipt.requestHash &&
    quoteHash === client.quoteHash && quoteHash === receipt.quoteHash, 'REQUEST_MISMATCH')
  insist(integer(receipt.completedAt) >= body.issuedAt && receipt.completedAt <= client.receivedAt,
    'CLOCK_MISMATCH')
  insist(receipt.destination === ROUTE, 'ROUTE_MISMATCH')
  insist(receipt.conversion === 'chat-text-to-responses.v1', 'UNKNOWN_CONVERSION')
  insist(receipt.finish === 'stop' && Array.isArray(bundle.chunks) && bundle.chunks.length > 0 &&
    bundle.chunks.length < 256 && bundle.chunks.length === receipt.frameCount, 'STREAM_INCOMPLETE')
  for (const chunk of bundle.chunks) insist(typeof chunk === 'string' && chunk.length > 0 && chunk.length <= 512)
  const responseHash = await digest({ session, id, chunks: bundle.chunks, finish: receipt.finish })
  insist(responseHash === receipt.responseHash && responseHash === client.responseHash, 'RESPONSE_MISMATCH')
  const text = bundle.chunks.join('')
  const before = await describe(request)
  const after = receipt.forwarded
  const changed = differences(before, after)
  for (const value of [after.model, receipt.upstreamModel, receipt.displayModel]) {
    insist(value === null || (typeof value === 'string' && /^[A-Za-z0-9_.-]{1,96}$/u.test(value)))
  }
  insist(['low', 'medium', 'high', null].includes(after.reasoning))
  insist(typeof after.store === 'boolean' && typeof after.stream === 'boolean')
  integer(after.maxOutput, 1, 65536)
  const models = [request.model, after.model, receipt.upstreamModel, receipt.displayModel]
  const known = models.filter(x => x !== null)
  const model = new Set(known).size > 1 ? 'different' : models.includes(null) ? 'unknown' : 'match'

  const settlement = await verifySigned(policy.ledger, 'settlement', bundle.settlement, 'LEDGER_SIGNATURE')
  exact(settlement, ['session', 'id', 'receiptHash', 'debit'])
  insist(settlement.id === id && settlement.session === session &&
    settlement.receiptHash === await digest(bundle.receipt), 'LEDGER_MISMATCH')
  const billing = reconcile(receipt.usage, quote.rate, settlement.debit)
  return {
    mode: LAB, signature: 'valid', privacy: 'no-real-route', origin: 'simulator',
    trust: 'local-checkpoint', verifiedAt: client.receivedAt, onlineFreshness: 'unchecked',
    session, id, destination: receipt.destination,
    model, models: { requested: models[0], sent: models[1], upstream: models[2], displayed: models[3] },
    parameters: changed.length ? 'different' : 'match', changed,
    reasoning: { requested: before.reasoning, sent: after.reasoning },
    context: { requested: before.context.length, sent: after.context.length },
    conversion: receipt.conversion, chunks: receipt.frameCount, stream: 'complete',
    behavior: text === cases[client.sample].expected ? 'match' : 'different', billing,
    sample: client.sample, answer: text
  }
}

// This projection deliberately omits bodies, IDs, hashes, count and timing. It
// is never itself a signed proof. Only pass the result of verifyBundle here.
export function publicReport(verified) {
  const pick = (value, allowed) => allowed.includes(value) ? value : 'unknown'
  const state = value => pick(value, ['match', 'different'])
  return {
    kind: 'relaysignet.redacted.v1', evidence: 'summary-only', mode: LAB,
    privacy: 'no-real-route', origin: 'simulator', model: state(verified.model),
    parameters: state(verified.parameters), behavior: state(verified.behavior),
    billing: pick(verified.billing?.status, ['match', 'over', 'under'])
  }
}
