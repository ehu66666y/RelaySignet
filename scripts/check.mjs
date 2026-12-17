import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseInput, parseWire } from '../src/core/codec.mjs'
import { readGuide } from '../src/core/guide.mjs'
import { checkHome } from './review-home.mjs'
import { auditStatement } from '../src/core/statement.mjs'
import { experiments, poolMode } from '../src/pool/cases.mjs'
import { PROFILE, REVISION, VERSION } from '../src/protocol/policy.mjs'
import { publicReport, verifyBundle } from '../src/protocol/receipt.mjs'
import { corpusVersion, cases, scenarios } from '../src/lab/corpus.mjs'
import { runLab } from '../src/lab/run.mjs'
import { parseKit, publicRequest, questions } from '../src/work/public.mjs'
import { builtin } from '../src/work/builtin.mjs'
import { compose, tasks } from '../src/work/compose.mjs'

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
// Regression tripwires for this repository's static ESM layout. These do
// not replace code review or the full loopback capture.
for (const path of files('src/work')) {
  const code = read(path)
  assert.doesNotMatch(code, /node:|\b(?:process|globalThis|window|document|navigator|require)\b|\bimport\s*\(/u)
}
const sender = read('bin/public-kit.mjs')
assert.doesNotMatch(sender, /process\.stdin|readFile|createReadStream|process\.argv/u)
for (const path of ['bin/public-kit.mjs', 'src/local/public-client.mjs', 'src/local/model-wire.mjs', 'src/work/public.mjs']) {
  assert.doesNotMatch(read(path), /(?:private-chat|compose|\.\/http|privacy|\/pool|\/web|localToken|RELAYSIGNET_LOCAL_TOKEN|\.\/builtin|\.\/reference)/u)
}
for (const path of ['src/local/private-chat.mjs', 'src/local/client/chat.mjs']) {
  assert.doesNotMatch(read(path), /node:https|public-client|RELAYSIGNET_RELAY_KEY|innerHTML|sessionStorage|localStorage|WebSocket/u)
}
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
assert.equal(catalog.versions[0].alerts, 'relaysignet.observation.v1')
assert.deepEqual(catalog.versions[0].observerRoots, [])
assert.equal(catalog.versions[0].publicKit, 'opt-in-constant-prompt')
assert.equal(catalog.versions[0].privateChat, 'trusted-loopback-only')
assert.equal(catalog.versions[0].protocol, PROFILE.protocol)
assert.equal(catalog.versions[0].version, VERSION)

const docs = ['README.md', 'README.en.md', 'AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md',
  ...['docs', 'examples', 'data', '.github', 'test/fixtures'].flatMap(files).filter(f => f.endsWith('.md'))]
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
const guide = readGuide(read('docs/security.md'))
for (const name of ['README.md', 'README.en.md']) checkHome(name, read(name), guide)
assert.deepEqual(guide.sections.map(s => s.id), ['entry', 'content', 'gateway', 'provider', 'tools', 'integrity', 'evidence', 'ops', 'response'])
assert(guide.sections.every(g => g.rows.length >= 7))
for (const f of ['web/editor.mjs', 'web/app.mjs', 'web/render.mjs', 'web/work.mjs', 'web/native.mjs', 'web/alerts.mjs', 'web/security.mjs', 'web/fingerprint.mjs']) {
  for (const match of read(f).matchAll(/\$\('([a-z-]+)'\)/gu)) assert(ids.includes(match[1]), 'Missing id ' + match[1])
}
const worker = read('src/local/client/alert-worker.mjs')
for (const file of [...files('src/fingerprint'), 'web/fingerprint.mjs']) {
  assert.doesNotMatch(read(file), /node:|process\.env|fingerprint-client|private-chat|work\/|public-client|model-wire/u)
}
execFileSync(process.execPath, ['scripts/evaluate-fingerprints.mjs'], { windowsHide: true })
assert.doesNotMatch(worker, /\b(import|WebSocket|sendBeacon|XMLHttpRequest|indexedDB|eval)\b/u)
assert.deepEqual([...worker.matchAll(/\b(?:EventSource|fetch)\(([^,\n)]+)/gu)].map(m => m[1]),
  ["'/alerts/events'", "'/alerts/seen'"])
assert.doesNotMatch(read('src/local/observer.mjs'), /node:https|process\.|child_process|readFile|private-chat|demo\.mjs/u)
assert.match(html, /大幅提升你对受保护线路的信任程度/u)
assert.match(read('README.md'), /大幅提升你对受保护线路的信任程度/u)
for (const file of ['assets/relaysignet.svg', 'docs/assets/architecture.svg', 'docs/assets/edition.svg', 'docs/assets/overview.svg',
  'docs/assets/private-work.svg', 'docs/assets/native-flow.svg']) {
  assert.doesNotMatch(read(file), /<script|<foreignObject|(?:href|src)=(?!["']#)|\son\w+=/iu)
}
const example = await verifyBundle(strict('examples/alias/receipt.json'), strict('examples/alias/checkpoint.json'))
const work = parseInput(read('docs/data/work.json'))
const request = parseInput(read('examples/public-request.json'))
assert.deepEqual(parseKit(read('examples/public-kit.json')), builtin)
assert.deepEqual(request, publicRequest('synthetic-public'))
assert.equal(work.version, VERSION)
assert.equal(work.publicRequestSha256, createHash('sha256').update(JSON.stringify(request)).digest('hex'))
assert.equal(work.publicRequestBytes, Buffer.byteLength(JSON.stringify(request)))
assert.deepEqual(work.rows.map(r => r.task), Object.keys(tasks))
assert.equal(work.offlineReplays, work.publicRequests)
assert.equal(work.localSelections, questions.length)
assert.equal(work.exportHits + work.stationHits + work.realSubscriptions + work.externalCalls, 0)
assert.equal(work.uniqueRequestBodies + work.uniqueHostViews + work.uniqueAccountRecords, 3)
assert.match(compose('quote', parseInput(read('examples/private-quote.json'))), /460\.80 元/u)
assert.equal(example.model, 'different')
assert.equal(example.billing.expected, 180)
assert.deepEqual(publicReport(example), strict('examples/alias/summary.json'))
const bill = auditStatement(parseInput(read('examples/statement.json')))
assert.deepEqual([bill.expected, bill.delta, bill.status, bill.upstreamQuotaCost], ['0.221', '0.02', 'over', 'unknown'])
// Validate the shipped snapshot without requiring OpenSSL. The test suite
// independently replays every scenario over loopback and compares each field.
const pool = parseInput(read('docs/data/pool.json'))
assert.equal(pool.version, VERSION)
assert.equal(pool.kind, poolMode)
assert.equal(pool.remoteConnections, 0)
assert.equal(pool.actualSubscriptions, 0)
assert.equal(pool.hardwareProof, false)
const native = parseInput(read('docs/data/native.json'))
assert.equal(native.realProviderCalls, 0)
assert.equal(native.realAccountPrivacy, 'unknown')
assert.equal(native.hardwareAttested || native.modelInference, false)
assert.deepEqual(native.paths.map(p => p.api), ['responses', 'messages', 'chat'])
for (const p of native.paths) {
  assert(p.identicalApplicationBodies)
  assert.deepEqual(p.worlds.map(w => w.ownerFullExports), [0, 3, 2])
  assert(p.worlds.every(w => w.ownerHistory === 0 && w.stationHits === 0 && w.streamedBeforeEnd === 3))
}
assert.equal(Object.keys(native.controls).length, 5)
assert(Object.values(native.controls).every(c => c.accepted === 0))
for (const file of [...files('src/native'), 'src/core/markers.mjs', 'web/native.mjs']) {
  assert.doesNotMatch(read(file), /process\.env|public-client|private-chat|work\/|node:dns|node:dgram|node:http['"]/u)
}
assert.deepEqual(pool.rows.map(r => r.id), Object.keys(experiments))
for (const row of pool.rows) {
  assert.equal(row.realPrivateSend, false)
  assert.equal(row.privacy, 'risk')
  assert.equal(row.permission, 'unverified')
  if (row.providerRequests > 0) assert.equal(row.providerTls, 'TLSv1.3')
}
const counts = ['submitted', 'providerRequests', 'delivered', 'controlsDenied'].map(k =>
  pool.rows.reduce((n, row) => n + Number(row[k] ?? 0), 0))
assert.deepEqual(counts, [22, 19, 14, 120])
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
  ' local links · ' + recorded.rows.length + ' lab cases · ' + pool.rows.length +
  ' pool records · 27 native transfers · ' + work.publicRequests + ' private variants · published receipt, invoice and policy')
