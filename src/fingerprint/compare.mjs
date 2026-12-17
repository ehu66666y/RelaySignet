// Conditional two-sample test for a claim fixed before looking at the data.
// Distances are measured in millionths of a bit per probe. The integer
// representation makes score ties independent of the order of categories.
import { insist } from '../core/codec.mjs'
import { ENROLL, REPEATS, checkSample } from './sample.mjs'

export const DRAWS = 1999
export const ALPHA = 0.01
const N = ENROLL + REPEATS
const contribution = Array.from({ length: ENROLL + 1 }, (_, a) =>
  Array.from({ length: REPEATS + 1 }, (_, b) => {
    const p = a / ENROLL
    const q = b / REPEATS
    const m = (p + q) / 2
    return ((p ? p * Math.log2(p / m) : 0) + (q ? q * Math.log2(q / m) : 0)) / 2
  }))

const bits = new Uint8Array(1 << N)
for (let i = 1; i < bits.length; i++) bits[i] = bits[i >>> 1] + (i & 1)
const subsets = []
for (let mask = 0; mask < bits.length; mask++) if (bits[mask] === REPEATS) subsets.push(mask)

// Fixed, independent draws per probe position. These are simulation draws,
// never keys or nonces. Reuse the same draws for every label and every run.
function draws() {
  let state = 20261217
  const limit = Math.floor(2 ** 32 / subsets.length) * subsets.length
  function pick() {
    do {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      state >>>= 0
    } while (state >= limit || !state)
    return subsets[state % subsets.length]
  }
  return Array.from({ length: 32 }, () => Uint32Array.from({ length: DRAWS }, pick))
}
const masks = draws()
const cache = new Map()

// Given pooled token counts, relabeling all 18 observations is equivalent
// to choosing six positions without replacement. Only the multiplicities
// matter under the null. Cache by histogram, never by model or answer.
function nullScores(counts, index) {
  const key = index + '|' + counts.join(',')
  let scores = cache.get(key)
  if (!scores) {
    scores = new Uint32Array(DRAWS)
    const shifts = counts.map(n => (1 << n) - 1)
    for (let d = 0; d < DRAWS; d++) {
      let mask = masks[index][d]
      let sum = 0
      for (let j = 0; j < counts.length; j++) {
        const b = bits[mask & shifts[j]]
        sum += contribution[counts[j] - b][b]
        mask >>>= counts[j]
      }
      scores[d] = Math.round(1e6 * sum)
    }
    if (cache.size >= 2048) cache.delete(cache.keys().next().value)
    cache.set(key, scores)
  }
  return scores
}

function distance(a, b) {
  const hist = new Map()
  for (const k of a) hist.set(k, (hist.get(k) ?? 0) + 1)
  for (const k of b) hist.set(k, (hist.get(k) ?? 0) + 16)
  let js = 0
  const counts = []
  for (const entry of hist.values()) {
    const x = entry & 15
    const y = entry >>> 4
    counts.push(x + y)
    js += contribution[x][y]
  }
  return { score: Math.round(1e6 * js), counts: counts.sort((x, y) => y - x) }
}

export function testPair(reference, cells, ids) {
  const nulls = new Uint32Array(DRAWS)
  const detail = []
  let sum = 0
  for (const [i, id] of ids.entries()) {
    const { score, counts } = distance(reference[id], cells[id])
    sum += score
    detail.push({ id, js: score / 1e6 })
    const shuffled = nullScores(counts, i)
    for (let d = 0; d < DRAWS; d++) nulls[d] += shuffled[d]
  }
  let extreme = 0
  for (let i = 0; i < DRAWS; i++) if (nulls[i] >= sum) extreme++
  return { js: Math.round(sum / ids.length) / 1e6, p: (extreme + 1) / (DRAWS + 1), detail }
}

export function compareAll(suite, reference, sample) {
  const ids = checkSample(suite, reference, sample)
  return Object.entries(reference.models).map(([name, rows]) => ({
    name, ...testPair(rows, sample.cells, ids)
  })).sort((a, b) => a.js - b.js || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

function compact({ name, js, p }) { return { name, js, p } }

export function classify(result, compatible) {
  if (result.p <= ALPHA) return 'different'
  if (compatible !== 1 || result.p <= 0.05) return 'ambiguous'
  return 'compatible'
}

export function verifyFingerprint(suite, reference, sample, claim) {
  insist(typeof claim === 'string' && Object.hasOwn(reference.models, claim), 'UNKNOWN_REFERENCE')
  const ranking = compareAll(suite, reference, sample)
  const candidates = ranking.filter(r => r.p > ALPHA)
  const target = ranking.find(r => r.name === claim)
  return {
    kind: 'rs.fingerprint-report.v1', suite: suite.id, mode: sample.mode,
    observations: target.detail.length * REPEATS, probes: target.detail.length,
    source: suite.stats.source, scope: 'behavior-only', draws: DRAWS, alpha: ALPHA,
    result: classify(target, candidates.length), claimed: compact(target),
    plausible: candidates.length, alternatives: candidates.filter(r => r !== target).map(compact),
    nearest: ranking.slice(0, 5).map(compact), distances: target.detail,
    identity: 'unverified', privacy: 'not-assessed'
  }
}

export function verifyPair(suite, reference, sample, baseline) {
  const ids = checkSample(suite, reference, sample)
  checkSample(suite, reference, baseline, true)
  insist(sample.mode === baseline.mode, 'MODE_MISMATCH')
  const target = testPair(baseline.cells, sample.cells, ids)
  return {
    kind: 'rs.fingerprint-report.v1', suite: suite.id, mode: sample.mode,
    observations: ids.length * REPEATS, probes: ids.length, source: 'local-baseline',
    scope: 'behavior-only', draws: DRAWS, alpha: ALPHA,
    result: target.p <= ALPHA ? 'different' : 'inconclusive',
    claimed: compact({ name: 'local-baseline', ...target }), distances: target.detail,
    identity: 'unverified', privacy: 'not-assessed'
  }
}
