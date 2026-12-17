import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseWire } from '../src/core/codec.mjs'
import { PROFILE, REVISION, VERSION } from '../src/protocol/policy.mjs'
import { publicReport, verifyBundle } from '../src/protocol/receipt.mjs'
import { corpusVersion, cases, scenarios } from '../src/lab/corpus.mjs'
import { runLab } from '../src/lab/run.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)
const read = file => readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))
const strict = file => parseWire(read(file).replace(/\r?\n$/u, ''))
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const path = join(dir, entry.name)
  assert(!entry.isSymbolicLink(), 'Unexpected symlink in source tree')
  return entry.isDirectory() ? files(path) : [path]
})
const source = ['bin', 'src', 'scripts', 'web', 'test'].flatMap(files).filter(f => f.endsWith('.mjs'))
for (const file of source) {
  execFileSync(process.execPath, ['--check', file], { windowsHide: true })
  const code = read(file)
  if (file.startsWith('web' + sep) || file.startsWith('src' + sep) && !file.startsWith(join('src', 'local') + sep)) {
    assert.doesNotMatch(code, /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|innerHTML|eval)\b/u)
  }
}
const pkg = json('package.json')
assert.equal(pkg.version, VERSION)
assert.equal(pkg.license, 'MIT')
assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0)
assert.deepEqual(Object.keys(json('package-lock.json').packages), [''])
const catalog = json('releases/catalog.json')
assert.equal(catalog.latest, VERSION)
assert.equal(catalog.minimumLabRevision, REVISION)
assert.deepEqual(catalog.productionRoots, [])
assert.deepEqual(catalog.approvedProductionMeasurements, [])
assert.equal(catalog.versions[0].privateIngress, false)
assert.equal(catalog.versions[0].protocol, PROFILE.protocol)
assert.equal(catalog.versions[0].version, VERSION)

const docs = ['README.md', 'README.en.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md',
  ...['docs', 'examples', '.github'].flatMap(files).filter(f => f.endsWith('.md'))]
let links = 0
for (const doc of docs) {
  const data = read(doc)
  assert.equal(data.split('\n').filter(line => line.startsWith('```')).length % 2, 0, doc)
  for (const match of data.matchAll(/(?:\]\(|(?:src|href)=")([^")\s]+)(?:\)|")/gu)) {
    const link = match[1]
    if (link.startsWith('https://')) continue
    const [path, id] = link.split('#')
    const full = path ? resolve(dirname(doc), decodeURIComponent(path)) : resolve(doc)
    assert(!relative(root, full).startsWith('..'), 'Out-of-tree link ' + link)
    assert(statSync(full).isFile(), doc + ' → ' + link)
    if (id) assert(read(full).includes('id="' + id + '"'), doc + ' → ' + link)
    links++
  }
}
const html = read('web/index.html')
assert.doesNotMatch(html, /<(script|link|img)[^>]+(?:src|href)=["']https?:/iu)
const ids = [...html.matchAll(/\bid="([^"]+)"/gu)].map(match => match[1])
assert.equal(ids.length, new Set(ids).size, 'Duplicate HTML id')
for (const icon of html.matchAll(/<use href="#([^"]+)"/gu)) assert(ids.includes(icon[1]))
for (const f of ['web/editor.mjs', 'web/app.mjs', 'web/render.mjs']) {
  for (const match of read(f).matchAll(/\$\('([a-z-]+)'\)/gu)) assert(ids.includes(match[1]), 'Missing id ' + match[1])
}
for (const file of ['assets/relaysignet.svg', 'docs/assets/architecture.svg', 'docs/assets/edition.svg']) {
  assert.doesNotMatch(read(file), /<script|<foreignObject|(?:href|src)=(?!["']#)|\son\w+=/iu)
}
const example = await verifyBundle(strict('examples/alias/receipt.json'), strict('examples/alias/checkpoint.json'))
assert.equal(example.model, 'different')
assert.equal(example.billing.expected, 180)
assert.deepEqual(publicReport(example), strict('examples/alias/summary.json'))
const corpus = json('docs/data/corpus.json')
assert.equal(corpus.corpusVersion, corpusVersion)
assert.deepEqual(corpus.cases, cases)
const recorded = json('docs/data/scenarios.json')
assert.equal(recorded.version, VERSION)
assert.deepEqual(recorded.rows.map(r => r.scenario), Object.keys(scenarios))
for (const row of recorded.rows) {
  const r = await runLab({ sample: recorded.sample, scenario: row.scenario })
  assert.equal(r.sealedRequests, row.sealedRequests)
  assert.equal(r.ok ? 'verified' : r.code, row.result)
  if (r.ok) {
    const report = publicReport(r.verified)
    for (const key of ['model', 'parameters', 'behavior', 'billing']) assert.equal(report[key], row[key])
    assert.deepEqual(r.verified.changed, row.changed)
  }
}
console.log('PASS · ' + source.length + ' modules · ' + docs.length + ' documents · ' + links +
  ' local links · ' + recorded.rows.length + ' lab cases · published example and policy')
