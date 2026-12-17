import { bytes, canonical, decode, exact, insist, parseWire, Refusal } from '../core/codec.mjs'
import { cases } from './corpus.mjs'
import { ROUTE } from '../protocol/policy.mjs'

export function convert(request, scenario) {
  const actual = structuredClone(request)
  if (scenario === 'alias') actual.model = 'rs-text-small'
  if (scenario === 'inject') actual.messages.unshift({ role: 'system', text: '附加的合成指令' })
  if (scenario === 'shorten') actual.messages.splice(1, 1)
  if (scenario === 'downgrade') actual.reasoning = 'low'
  return {
    endpoint: scenario === 'wrong-route' ? 'https://other.invalid/v1/responses' : ROUTE,
    body: {
      model: actual.model, reasoning: { effort: actual.reasoning }, max_output_tokens: actual.maxOutput,
      store: actual.store, stream: actual.stream,
      input: actual.messages.map(({ role, text }) => ({ role, content: [{ type: 'input_text', text }] }))
    }
  }
}

// Reconstruct the parameters from the actual outbound representation. Do not
// reuse the client snapshot when describing the gateway's forwarded input.
export function readOutbound(body) {
  exact(body, ['model', 'reasoning', 'max_output_tokens', 'store', 'stream', 'input'])
  exact(body.reasoning, ['effort'])
  return {
    model: body.model, reasoning: body.reasoning.effort,
    maxOutput: body.max_output_tokens, store: body.store, stream: body.stream,
    messages: body.input.map(item => {
      exact(item, ['role', 'content'])
      insist(item.content.length === 1, 'TEXT_ONLY')
      exact(item.content[0], ['type', 'text'])
      insist(item.content[0].type === 'input_text', 'TEXT_ONLY')
      return { role: item.role, text: item.content[0].text }
    })
  }
}

export function simulatedSse(body, scenario, sample) {
  const answer = scenario === 'wrong-answer' ? '合成偏差' : cases[sample].expected
  const characters = Array.from(answer)
  const usage = {
    input: Math.ceil(bytes(canonical(body.input)).length / 4),
    cachedInput: 0, output: Math.ceil(bytes(answer).length / 4)
  }
  const events = [{ type: 'response.created', model: scenario === 'missing-model' ? null : body.model }]
  for (let i = 0; i < characters.length; i += 2) {
    events.push({ type: 'response.output_text.delta', delta: characters.slice(i, i + 2).join('') })
  }
  events.push({ type: 'response.completed', usage: scenario === 'missing-usage' ? null : usage })
  if (scenario === 'upstream-error') events.splice(1, 1, { type: 'error', detail: 'synthetic-private-error' })
  if (scenario === 'tool-output') events.splice(1, 1, { type: 'tool_call', arguments: 'synthetic-tool-secret' })
  return bytes(events.map(event => 'data: ' + canonical(event) + '\r\n\r\n').join(''))
}

// Deliberately small, closed SSE dialect for the mock provider only. Input may
// split a multi-byte code point. Never release a partial answer on failure.
export function parseSyntheticSse(parts) {
  const chunks = []
  let total = 0
  let model
  let usage
  let pending = ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  try {
    for (const part of parts) {
      total += part.length
      insist(total <= 65536)
      pending += decoder.decode(part, { stream: true })
      const records = pending.split(/\r?\n\r?\n/u)
      pending = records.pop()
      for (const record of records) {
        insist(record.startsWith('data: ') && usage === undefined)
        const event = parseWire(record.slice(6))
        if (model === undefined) {
          exact(event, ['type', 'model'])
          insist(event.type === 'response.created' && (event.model === null || typeof event.model === 'string'))
          model = event.model
        } else if (event.type === 'response.output_text.delta') {
          exact(event, ['type', 'delta'])
          insist(typeof event.delta === 'string' && event.delta.length > 0 && chunks.length < 255)
          chunks.push(event.delta)
        } else {
          exact(event, ['type', 'usage'])
          insist(event.type === 'response.completed' && chunks.length > 0)
          usage = event.usage
        }
      }
    }
    insist(pending + decoder.decode() === '' && usage !== undefined)
    return { chunks, model, usage }
  } catch {
    throw new Refusal('UPSTREAM_REJECTED')
  }
}

export function mockProvider(outbound, scenario, sample) {
  insist(outbound.endpoint === ROUTE, 'ROUTE_MISMATCH')
  const data = simulatedSse(outbound.body, scenario, sample)
  const parts = []
  for (let i = 0; i < data.length; i += 13) parts.push(data.subarray(i, i + 13))
  return parseSyntheticSse(parts)
}
