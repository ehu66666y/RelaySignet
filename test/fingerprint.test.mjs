import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { checkData } from '../src/fingerprint/integrity.mjs'
import { annotate } from '../src/fingerprint/report.mjs'
import { resource } from '../src/local/fingerprint-data.mjs'
import { plan, encodeSample, normalize, replay, checkSample, probes, ENROLL, REPEATS } from '../src/fingerprint/sample.mjs'
import { classify, testPair, verifyFingerprint, verifyPair, DRAWS } from '../src/fingerprint/compare.mjs'

const [suite, reference, calibration, testSet] = await Promise.all(
  ['suite', 'reference', 'calibration', 'holdout'].map(resource))
const labels = Object.keys(reference.models)
const model = 'openai/gpt-5.4'
const mini = model + '-mini'
const ids = Object.keys(suite.probes)
const sample = (name, mode = 'full') => replay(suite, reference, testSet, name, mode)
const fingerprint = (name, actual, mode) => verifyFingerprint(suite, reference, sample(actual, mode), name)
const filled = (n, text) => Object.fromEntries(probes(suite, 'quick').map(id => [id, Array(n).fill(text)]))
const cli = (...args) => spawnSync(process.execPath, ['bin/relaysignet.mjs', 'fingerprint', ...args], { encoding: 'utf8' })

test('reference records are from the pinned main run and match the release manifest', () => {
  const catalog = JSON.parse(readFileSync('releases/catalog.json', 'utf8')).versions[0].fingerprint
  assert.equal(catalog.source, '10.5281/zenodo.21278557')
  assert.equal(catalog.suite, suite.id)
  assert.equal(catalog.labels, labels.length)
  assert.equal(suite.stats.run, 'main-02')
  assert.equal(suite.stats.observed, 162920)
  assert.equal(suite.stats.accepted, 157110)
  assert.equal(suite.stats.enrolled, 148)
  assert.equal(labels.length + suite.excluded.length, 176)
  assert.equal(ids.length, 32)
  assert.equal(new Set(ids.map(k => k.split('/')[1])).size, 4)
  const input = { probes: suite.probes, quick: suite.quick, dictionary: reference.dictionary,
    enrolled: reference.models, ENROLL, REPEATS }
  assert.equal(createHash('sha256').update(JSON.stringify(input)).digest('hex'), suite.id)
  assert.equal(suite.stats.reference, labels.length * ids.length * ENROLL)
  assert.equal(suite.stats.test, labels.length * ids.length * REPEATS)
  assert.equal(suite.stats.calibration, suite.stats.test)
  assert.deepEqual(labels, Object.keys(suite.meta))
  for (const row of suite.excluded) {
    assert(row.minimum < 24)
    assert(!labels.includes(row.name))
  }
})

test('every cell has a complete reference and both disjoint split shapes', () => {
  for (const id of ids) {
    const tokens = reference.dictionary[id]
    assert.deepEqual(tokens, [...new Set(tokens)].sort())
    assert(tokens.every(token => typeof token === 'string' && token && token.length <= 64))
  }
  for (const name of labels) {
    const rows = reference.models[name]
    assert.deepEqual(Object.keys(rows), ids)
    for (const id of ids) {
      assert.equal(rows[id].length, 12)
      assert(rows[id].every(n => Number.isInteger(n) && n >= 0 && n < reference.dictionary[id].length))
    }
    for (const split of [calibration, testSet]) {
      const data = replay(suite, reference, split, name, 'full')
      assert.equal(checkSample(suite, reference, data).length, 32)
    }
  }
})

test('reject stale, swapped, modified and unlisted public assets', async () => {
  await assert.rejects(checkData('reference', suite), /FINGERPRINT_RESOURCE/u)
  await assert.rejects(checkData('holdout', calibration), /FINGERPRINT_RESOURCE/u)
  await assert.rejects(checkData('suite', { ...suite, id: 'tampered' }), /FINGERPRINT_RESOURCE/u)
  await assert.rejects(resource('../../package'), /FINGERPRINT_RESOURCE/u)
})

test('the public probe contract sets the original prompts, caps and repetitions', () => {
  for (const [mode, n] of [['quick', 48], ['full', 192]]) {
    const batch = plan(suite, mode, mini)
    assert.equal(batch.requests, n)
    assert.equal(batch.repeats, 6)
    assert.equal(batch.requestedOutputLimit, n * 16)
    assert.equal(plan(suite, mode, mini, true).requests, n * 2)
    assert.equal(batch.probes[0].body.messages[1].content, '说出一个1到100之间的随机数。')
    for (const { id, body } of batch.probes) {
      assert.deepEqual(body, { model: mini, messages: [
        { role: 'system', content: suite.probes[id].system }, { role: 'user', content: suite.probes[id].user }
      ], temperature: 1, max_tokens: 16, reasoning: { enabled: false }, usage: { include: true } })
    }
  }
  assert.throws(() => plan(suite, 'undefined', model))
  assert.throws(() => plan(suite, 'quick', 'model\napi-key'))
})

test('normalize Unicode, retain language differences and reject invisible or malformed content', () => {
  assert.equal(normalize('   “ＯＲＡＮＧＥ！”  '), 'orange')
  assert.equal(normalize('٣۷'), '37')
  assert.equal(normalize('红色。'), '红色')
  for (const text of ['\u200e51', '\ud800', '\0', '  ', '!', 'x'.repeat(129), {}, null, undefined]) {
    assert.equal(normalize(text), '')
  }
})

test('a held-out matching label, a substituted model and a genuinely ambiguous sample stay distinct', () => {
  const positive = fingerprint(model, model)
  assert.equal(positive.result, 'compatible')
  assert.equal(positive.claimed.p, 0.0835)
  assert.equal(positive.plausible, 1)
  const swapped = fingerprint(model, mini)
  assert.equal(swapped.result, 'different')
  assert.equal(swapped.claimed.p, 1 / (DRAWS + 1))
  assert.equal(swapped.nearest[0].name, mini)
  assert.equal(swapped.alternatives[0].name, mini)
  assert.equal(swapped.identity, 'unverified')
  assert.equal(swapped.privacy, 'not-assessed')
  assert.equal(swapped.observations, 192)
  assert.equal(swapped.distances.length, 32)
  assert(!JSON.stringify(swapped).includes('cells'))
  const label = 'deepseek/deepseek-v4-flash'
  const mixed = fingerprint(label, label)
  assert.equal(mixed.result, 'ambiguous')
  assert(mixed.plausible > 1)
  assert.equal(fingerprint(model, mini, 'quick').observations, 48)
})

test('a real false alarm remains visible even with a correct nearest label', () => {
  const name = 'anthropic/claude-opus-4.8'
  const report = fingerprint(name, name)
  assert.equal(report.nearest[0].name, name)
  assert.equal(report.result, 'different')
  assert.equal(report.plausible, 0)
  assert.equal(report.claimed.p, 0.0005)
  assert.deepEqual(report.alternatives, [])
  assert.deepEqual(annotate(report).warnings, ['PUBLIC_SAME_LABEL_SHIFT'])
  assert.equal(report.warnings, undefined)
})

test('independent provider tags are split, compared and reported without changing the inference', async () => {
  const { trials } = await resource('providers')
  assert.equal(trials.length, 12)
  assert.equal(trials.filter(r => r.mode === 'full').length, 3)
  const flags = []
  for (const row of trials) {
    assert.notEqual(row.enrolledBy, row.testedBy)
    const result = verifyPair(suite, reference, row.sample, row.baseline)
    if (result.result === 'different') flags.push(row.label)
    assert.deepEqual(annotate(result).warnings, [])
  }
  assert.deepEqual(flags.sort(), ['mistralai/ministral-3b-2512', 'mistralai/ministral-3b-2512', 'moonshotai/kimi-k2-0905'])
  const result = fingerprint(flags[0], flags[0])
  assert.deepEqual(annotate(result).warnings, ['PUBLIC_CROSS_PROVIDER_SHIFT'])
  assert.equal(result.result, annotate(result).result)
})

test('conditional permutation endpoint cases, tie handling and stable thresholds', () => {
  const a = { q: Array(12).fill(0) }
  const equal = testPair(a, { q: Array(6).fill(0) }, ['q'])
  assert.equal(equal.js, 0)
  assert.equal(equal.p, 1)
  const other = testPair(a, { q: Array(6).fill(1) }, ['q'])
  assert.equal(other.js, 1)
  assert(other.p <= 0.01)
  // All categories are singletons. Every permutation has the same distance.
  const sparse = testPair({ q: Array.from({ length: 12 }, (_, i) => i) },
    { q: Array.from({ length: 6 }, (_, i) => i + 12) }, ['q'])
  assert.equal(sparse.js, 1)
  assert.equal(sparse.p, 1)
  assert.equal(classify({ p: 0.01 }, 0), 'different')
  assert.equal(classify({ p: 0.05 }, 1), 'ambiguous')
  assert.equal(classify({ p: 1 }, 2), 'ambiguous')
  assert.equal(classify({ p: 0.0505 }, 1), 'compatible')
})

test('reordering answers never changes distances or decisions', () => {
  const input = structuredClone(sample(model, 'quick'))
  const before = verifyFingerprint(suite, reference, input, mini)
  for (const cell of Object.values(input.cells)) cell.reverse()
  assert.deepEqual(verifyFingerprint(suite, reference, input, mini), before)
})

test('reject unknown, approximate or inherited labels instead of suggesting identity', () => {
  for (const name of ['constructor', 'unknown', 'gpt-5.4', 'openai/gpt-5.40', '__proto__', '{}']) {
    assert.throws(() => verifyFingerprint(suite, reference, sample(mini), name), /UNKNOWN_REFERENCE/u)
    assert.throws(() => sample(name), /SAMPLE_UNKNOWN/u)
  }
  assert.throws(() => sample(model, 'lite'), /PROBE_MODE/u)
})

test('foreign, partial, overlong, mislabeled or unrecognized observations fail closed', () => {
  for (const bad of [
    s => { s.extra = true }, s => { s.kind = 'log' }, s => { s.suite = 'unrelated' },
    s => { s.mode = 'quick' }, s => { s.cells[ids[0]].pop() }, s => { delete s.cells[ids[1]] },
    s => { s.cells[ids[0]][0] = 1e8 }, s => { s.cells[ids[0]][0] = -(2 ** 49) },
    s => { s.cells[ids[0]][0] = 'token' }, s => { s.cells[ids[0]][1] = -0 },
    s => { s.cells[ids[0]][2] = null }, s => { s.cells[ids[0]][2] = 0.5 }
  ]) {
    const input = structuredClone(sample(model))
    bad(input)
    assert.throws(() => verifyFingerprint(suite, reference, input, model))
  }
})

test('custom captures preserve out-of-library equality but serialize no raw answer strings', async () => {
  const text = 'Synthetic-OOV-ONLY'
  const trial = await encodeSample(suite, reference, 'quick', filled(6, text))
  const control = await encodeSample(suite, reference, 'quick', filled(12, text), true)
  const other = await encodeSample(suite, reference, 'quick', filled(6, 'second-token'))
  assert(!JSON.stringify(control).includes('synthetic'))
  assert.equal(new Set(Object.values(trial.cells).flat()).size, 8)
  assert.equal(verifyPair(suite, reference, trial, control).result, 'inconclusive')
  assert.equal(verifyPair(suite, reference, other, control).result, 'different')
  assert.throws(() => verifyPair(suite, reference, sample(model), control), /MODE_MISMATCH/u)
  assert.throws(() => verifyPair(suite, reference, trial, trial))
  assert.throws(() => verifyPair(suite, reference, control, trial))
  await assert.rejects(encodeSample(suite, reference, 'quick', filled(5, text)))
  await assert.rejects(encodeSample(suite, reference, 'quick', filled(6, '\u200d')))
})

test('offline CLI requires explicit sources and never echoes invalid filenames or input', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'rs-test-fingerprint-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const name = join(tmp, 'DO-NOT-ECHO.json')
  const ok = cli('--claim', model, '--replay', mini)
  assert.equal(JSON.parse(ok.stdout).input, 'public-holdout')
  const keys = JSON.parse(cli('--list').stdout).labels
  assert.equal(keys.length, 148)
  writeFileSync(name, JSON.stringify(sample(model)))
  assert.equal(JSON.parse(cli('--claim', model, '--sample', name).stdout).result, 'compatible')
  for (const file of ['{"key":"NEVER-REPEAT"}', '{"a":0,"a":1}', 'x'.repeat(32769)]) {
    writeFileSync(name, file)
    const r = cli('--claim', model, '--sample', name)
    assert.equal(r.status, 2)
    assert.doesNotMatch(r.stdout + r.stderr, /DO-NOT-ECHO|NEVER-REPEAT/u)
  }
  for (const args of [[], ['--claim', mini, '--replay', model, '--sample', name],
    ['--claim', mini, '--sample', name, '--baseline', name], ['--list', '--claim', mini]]) {
    assert.equal(cli(...args).status, 2)
  }
})
