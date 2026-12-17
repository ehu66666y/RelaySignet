import { bytes, exact, insist, integer } from '../core/codec.mjs'

export const REPEATS = 6
export const ENROLL = 12
export const WIRE = 'rs.fingerprint.v1'
export const BASELINE = 'rs.fingerprint-baseline.v1'

export function normalize(text) {
  if (typeof text !== 'string' || !text.isWellFormed() || text.length > 128 ||
      /[\p{Cf}\p{Cs}\p{Co}\p{Cn}]/u.test(text)) return ''
  const token = text.normalize('NFKC').trim().toLowerCase()
    .replace(/\s+/gu, ' ').replace(/^[\p{P} ]+|[\p{P} ]+$/gu, '')
    .replace(/[٠-٩۰-۹]/gu, digit => String(digit.charCodeAt(0) & 15))
  return !token || token.length > 64 || /[\p{Cc}<>]/u.test(token) ? '' : token
}

export function probes(suite, mode) {
  insist(mode === 'quick' || mode === 'full', 'PROBE_MODE')
  return Object.keys(suite.probes).filter(id => mode === 'full' || suite.quick.includes(id))
}

export function probeBody(suite, id, model) {
  insist(typeof model === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/u.test(model), 'PROBE_MODEL')
  insist(Object.hasOwn(suite.probes, id), 'PROBE_ID')
  const { system, user } = suite.probes[id]
  return {
    model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 1, max_tokens: 16, reasoning: { enabled: false }, usage: { include: true }
  }
}

export function plan(suite, mode, model = 'example-model', baseline = false) {
  const ids = probes(suite, mode)
  const repeats = baseline ? ENROLL : REPEATS
  return {
    suite: suite.id, mode, kind: baseline ? BASELINE : WIRE, repeats, requests: ids.length * repeats,
    requestedOutputLimit: ids.length * repeats * 16,
    probes: ids.map(id => ({ id, body: probeBody(suite, id, model) }))
  }
}

// Public categories are indexed. A novel token gets a negative, probe-specific
// SHA-256 prefix, shared between captures for offline peer comparison. These
// codes are not secret, are not signatures and can be guessed for short words.
export async function encodeCell(dictionary, id, responses, repeats = REPEATS) {
  insist(Array.isArray(responses) && responses.length === repeats, 'INCOMPLETE_PROBE')
  return Promise.all(responses.map(async raw => {
    const token = normalize(raw)
    insist(token, 'INVALID_PROBE_ANSWER')
    const known = dictionary.indexOf(token)
    if (known >= 0) return known
    const hash = await crypto.subtle.digest('SHA-256', bytes('rs.probe.v1\0' + id + '\0' + token))
    return -1 - new Uint8Array(hash, 0, 6).reduce((n, byte) => n * 256 + byte, 0)
  }))
}

export function checkSample(suite, reference, sample, baseline = false) {
  exact(sample, ['kind', 'suite', 'mode', 'cells'], 'SAMPLE_FORMAT')
  insist(sample.kind === (baseline ? BASELINE : WIRE) &&
    sample.suite === suite.id && reference.suite === suite.id, 'SUITE_MISMATCH')
  const ids = probes(suite, sample.mode)
  exact(sample.cells, ids, 'INCOMPLETE_PROBE')
  for (const id of ids) {
    const items = sample.cells[id]
    insist(Array.isArray(items) && items.length === (baseline ? ENROLL : REPEATS), 'INCOMPLETE_PROBE')
    for (const code of items) integer(code, -(2 ** 48), reference.dictionary[id].length - 1)
  }
  return ids
}

export async function encodeSample(suite, reference, mode, answers, baseline = false) {
  const ids = probes(suite, mode)
  exact(answers, ids, 'INCOMPLETE_PROBE')
  const cells = {}
  for (const id of ids) cells[id] = await encodeCell(reference.dictionary[id], id, answers[id], baseline ? ENROLL : REPEATS)
  const result = { kind: baseline ? BASELINE : WIRE, suite: suite.id, mode, cells }
  checkSample(suite, reference, result, baseline)
  return result
}

export function replay(suite, reference, split, name, mode) {
  insist(split.suite === suite.id && Object.hasOwn(split.samples, name), 'SAMPLE_UNKNOWN')
  const cells = Object.fromEntries(probes(suite, mode).map(id => [id, split.samples[name][id]]))
  const result = { kind: WIRE, suite: suite.id, mode, cells }
  checkSample(suite, reference, result)
  return result
}
