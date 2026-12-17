import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { readGuide } from '../src/core/guide.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const pages = ['README.md', 'README.en.md']

// Treat layout, badges, headings, destination changes, punctuation and version
// bumps as editorial metadata. A release also needs revised reader-facing text.
function body(source) {
  const lines = source.replaceAll('\r\n', '\n').split('\n')
  const top = lines.findIndex(line => line.startsWith('> **'))
  assert(top >= 0, 'Keep the opening trust statement and navigation')
  let code = false
  const copy = []
  for (const raw of lines.slice(top + 1)) {
    if (raw.startsWith('```')) { code = !code; continue }
    if (code || /^(?:#|<|!|>)/u.test(raw)) continue
    const text = raw.replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
      .normalize('NFKC').toLowerCase().replace(/\bv?\d+(?:\.\d+)*\b/gu, '')
      .replace(/[^\p{L}]/gu, '')
    if (text) copy.push(text)
  }
  return copy
}

export function checkRewrite(previous, current, name) {
  const old = body(previous)
  const now = body(current)
  const oldText = old.join('')
  const nowText = now.join('')
  assert(old.some(p => !nowText.includes(p)) && now.some(p => !oldText.includes(p)),
    name + ' · revise existing body copy, not only headings, links, versions or new sections')
}

export function checkHome(name, text, guide) {
  for (const link of ['docs/security.md', 'docs/incident.md', 'docs/architecture.md',
    'docs/safety-checks.md', 'docs/fingerprint.md', 'CHANGELOG.md', 'SECURITY.md', 'LICENSE']) {
    assert(text.includes('](' + link + ')') || text.includes('href="' + link + '"'), name + ' missing ' + link)
  }
  assert(!/^##[^\n]*\bv?\d+\.\d+\.\d+/imu.test(text), name + ' · put version entries in CHANGELOG.md')
  const claim = name === 'README.md' ? /(\d+) 类 (\d+) 项问题/u : /(\d+) issues in (\d+) areas/u
  const counts = text.match(claim)
  if (counts) {
    const expected = [guide.sections.length, guide.total]
    assert.deepEqual(counts.slice(1).map(Number), name === 'README.md' ? expected : expected.reverse(), name)
  }
  assert(body(text).length, name)
}

export function reviewRelease() {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const catalog = JSON.parse(read('releases/catalog.json'))
  const baseline = catalog.versions[1]?.version
  assert(/^\d+\.\d+\.\d+$/u.test(baseline) && baseline !== catalog.latest, 'Check prior release in catalog')
  const tag = 'v' + baseline
  const guide = readGuide(read('docs/security.md'))
  for (const path of pages) {
    checkHome(path, read(path), guide)
    const before = execFileSync('git', ['show', 'refs/tags/' + tag + ':' + path],
      { cwd: root, encoding: 'utf8', windowsHide: true })
    checkRewrite(before, read(path), path)
  }
  return tag
}

if (import.meta.main) console.log('Homepages revised since ' + reviewRelease())
