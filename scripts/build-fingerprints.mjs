import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { encodeCell, encodeSample, normalize, ENROLL, REPEATS } from '../src/fingerprint/sample.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const dir = join(root, 'data', 'fingerprint')
const input = process.argv[2]
assert(input, 'Expected the directory containing both original PAMELA archives')
const raw = execFileSync(process.platform === 'win32' ? 'python' : 'python3',
  ['-I', join(root, 'scripts', 'extract-fingerprints.py'), resolve(input)],
  { maxBuffer: 64 * 1024 * 1024, windowsHide: true, encoding: 'utf8' })
const lines = raw.trimEnd().split('\n')
const { probes, prompts, config } = JSON.parse(lines.shift())
const ids = Object.keys(probes)
assert.equal(ids.length, 32)
const quick = ids.filter(id => /^(num100|letter|color|animal)-random\/(en|zh)$/u.test(id))
assert.equal(quick.length, 8)
const groups = new Map()
let accepted = 0
for (const line of lines) {
  const [label, id, date, rep, provider, reported, rawAnswer] = JSON.parse(line)
  if (!groups.has(label)) groups.set(label, Object.fromEntries(ids.map(k => [k, []])))
  if (!normalize(rawAnswer)) continue
  groups.get(label)[id].push({ date, rep, provider, reported, rawAnswer })
  accepted++
}

const enrolled = {}
const calibration = {}
const holdout = {}
const excluded = []
const dictionary = Object.fromEntries(ids.map(key => [key, new Set()]))
const meta = {}
for (const name of [...groups.keys()].sort()) {
  const cells = groups.get(name)
  const minimum = Math.min(...ids.map(id => cells[id].length))
  if (minimum < ENROLL + 2 * REPEATS) {
    excluded.push({ name, minimum })
    continue
  }
  const providers = new Set()
  const reported = new Set()
  const dates = []
  enrolled[name] = {}
  calibration[name] = {}
  holdout[name] = {}
  for (const id of ids) {
    const rows = cells[id].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.rep - b.rep)
    const ref = rows.slice(0, ENROLL)
    const tune = rows.slice(ENROLL, ENROLL + REPEATS)
    const test = rows.slice(-REPEATS)
    assert.equal(new Set([...ref, ...tune, ...test].map(r => r.rep)).size, ENROLL + 2 * REPEATS)
    for (const row of ref) {
      dictionary[id].add(normalize(row.rawAnswer))
      if (row.provider) providers.add(row.provider)
      if (row.reported) reported.add(row.reported)
      dates.push(row.date.slice(0, 10))
    }
    enrolled[name][id] = ref.map(row => normalize(row.rawAnswer))
    calibration[name][id] = tune.map(row => row.rawAnswer)
    holdout[name][id] = test.map(row => row.rawAnswer)
  }
  dates.sort()
  meta[name] = { providers: providers.size, reported: [...reported].sort(), first: dates[0], last: dates.at(-1) }
}
for (const id of ids) dictionary[id] = [...dictionary[id]].sort()
for (const name in enrolled) {
  for (const id of ids) {
    const labels = dictionary[id]
    enrolled[name][id] = enrolled[name][id].map(token => labels.indexOf(token))
    for (const split of [calibration, holdout]) split[name][id] = await encodeCell(labels, id, split[name][id])
  }
}
const count = groups.size - excluded.length
const stats = {
  source: '10.5281/zenodo.21278557', software: '10.5281/zenodo.21278793', run: 'main-02',
  promptsSha256: prompts, configSha256: config, observed: lines.length, accepted, labels: groups.size,
  enrolled: count, reference: count * ids.length * ENROLL, calibration: count * ids.length * REPEATS,
  test: count * ids.length * REPEATS
}
const id = createHash('sha256').update(JSON.stringify({ probes, quick, dictionary, enrolled, ENROLL, REPEATS }))
  .digest('hex')
const pins = {}
const save = (file, value) => {
  const data = JSON.stringify(value)
  pins[file] = createHash('sha256').update(data).digest('hex')
  writeFileSync(join(dir, file + '.json'), data + '\n')
}
mkdirSync(dir, { recursive: true })
save('suite', { id, stats, quick, probes, meta, excluded })
save('reference', { suite: id, dictionary, models: enrolled })
save('calibration', { suite: id, samples: calibration })
save('holdout', { suite: id, samples: holdout })
// A separate diagnostic on the same original responses. Keep service
// providers disjoint here, unlike the chronological experiment above.
const trials = []
for (const mode of ['quick', 'full']) {
  const keys = mode === 'quick' ? quick : ids
  for (const label in enrolled) {
    const rows = groups.get(label)
    const providers = [...new Set(rows[keys[0]].map(row => row.provider).filter(Boolean))].sort()
    const buckets = providers.map(provider => {
      const matching = keys.map(k => rows[k].filter(row => row.provider === provider))
      return { provider, matching, min: Math.min(...matching.map(list => list.length)) }
    }).sort((a, b) => b.min - a.min)
    if (buckets.length < 2 || buckets[0].min < ENROLL || buckets[1].min < REPEATS) continue
    const capture = async (bucket, baseline) => {
      const values = Object.fromEntries(keys.map((k, i) => [k, (baseline
        ? bucket.matching[i].slice(0, ENROLL) : bucket.matching[i].slice(-REPEATS)).map(row => row.rawAnswer)]))
      return encodeSample({ probes, id, quick }, { suite: id, dictionary }, mode, values, baseline)
    }
    trials.push({ mode, label, enrolledBy: buckets[0].provider, testedBy: buckets[1].provider,
      baseline: await capture(buckets[0], true), sample: await capture(buckets[1], false) })
  }
}
save('providers', { suite: id, trials })
writeFileSync(join(root, 'src', 'fingerprint', 'pins.mjs'), [
  '// Generated by scripts/build-fingerprints.mjs from pinned Zenodo archives.',
  'export const pins = Object.freeze(' + JSON.stringify(pins, null, 2) + ')', ''
].join('\n'))
console.log({ id, ...stats })
